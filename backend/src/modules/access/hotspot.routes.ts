import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { asyncHandler, ApiError } from "../../utils/apiError";
import { paymentLimiter, authLimiter, hotspotStatusLimiter } from "../../middleware/rateLimiter";
import { decryptSecret } from "../../utils/crypto";
import { isSimulatedRouter } from "../routers/mikrotik.service";
import { validatePlan, shouldEnable } from "./access.policy";
import { accountInclude, createAccount, creditAccess, tokenHash } from "./access.service";
import { startPaystack, config, checkoutUrl } from "../payments/paystack.service";
import { normalizeMsisdn } from "../payments/mpesa.service";

export const hotspotRouter = Router();
const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
async function getRouter(id: string) {
  const router = await prisma.router.findFirst({where: {id, vendor: "MIKROTIK", hotspotServer: {not: null},
    hotspotLoginUrl: {not: null}, tenant: {status: {in: ["ACTIVE", "TRIAL"]}}}, include: {tenant: true}});
  if (!router) throw ApiError.notFound("Hotspot is not configured");
  return router;
}

hotspotRouter.get("/:routerId/packages", asyncHandler(async (req, res) => {
  const router = await getRouter(z.string().uuid().parse(req.params.routerId));
  const packages = await prisma.package.findMany({where: {tenantId: router.tenantId, isActive: true, authMode: {in: ["HOTSPOT", "BOTH"]}}, orderBy: {price: "asc"}});
  const data = packages.filter(p => {try {validatePlan(p, "HOTSPOT"); return true;} catch {return false;}}).map(p => ({
    id: p.id, name: p.name, price: p.price, validityMinutes: p.validityMinutes, downloadSpeedKbps: p.downloadSpeedKbps, uploadSpeedKbps: p.uploadSpeedKbps,
  }));
  res.json({data: {name: router.tenant.name, simulated:isSimulatedRouter(router.host), loginUrl: router.hotspotLoginUrl, packages: data}});
}));

hotspotRouter.post("/:routerId/purchase", paymentLimiter, asyncHandler(async (req, res) => {
  const {packageId, phone, email, token} = z.object({packageId: z.string().min(1), phone: z.string().min(9).max(20), email:z.string().email().max(254), token: tokenSchema}).parse(req.body);
  const router = await getRouter(z.string().uuid().parse(req.params.routerId));
  const msisdn = normalizeMsisdn(phone);
  if (!/^254[17]\d{8}$/.test(msisdn)) throw ApiError.badRequest("Enter a valid Kenyan mobile number");
  if (config().tenantId !== router.tenantId) throw ApiError.badRequest("Paystack is not configured for this ISP");
  // Do not accept a phone number as proof of ownership of an existing customer.
  const account = await prisma.$transaction(async tx => {
    const existing = await tx.accessAccount.findUnique({where: {portalTokenHash: tokenHash(token)}});
    if (existing) {
      if (existing.routerId !== router.id || existing.packageId !== packageId || existing.mode !== "HOTSPOT")
        throw ApiError.conflict("Purchase already started. Check its status.");
      return existing;
    }
    const customer = await tx.customer.create({data: {tenantId: router.tenantId, fullName: "Hotspot guest", phone: msisdn, status: "ACTIVE"}});
    const a = await createAccount(tx, {tenantId: router.tenantId, customerId: customer.id, routerId: router.id, packageId, mode: "HOTSPOT", portalToken: token});
    return tx.accessAccount.findUniqueOrThrow({where: {id: a.id}, include: {package: true, customer: true}});
  });
  res.status(202).json({data:await startPaystack(account.id,router.tenantId,email,"hotspot")});
}));

hotspotRouter.post("/:routerId/redeem", authLimiter, asyncHandler(async (req, res) => {
  const {code, token} = z.object({code: z.string().min(6).max(16), token: tokenSchema}).parse(req.body);
  const router = await getRouter(z.string().uuid().parse(req.params.routerId));
  await prisma.$transaction(async tx => {
    const voucher = await tx.voucher.findFirst({where: {code: code.toUpperCase(), tenantId: router.tenantId, status: "UNUSED", OR: [{expiresAt: null}, {expiresAt: {gt: new Date()}}]}, include: {package: true}});
    if (!voucher) throw ApiError.notFound("Voucher is invalid or expired");
    validatePlan(voucher.package, "HOTSPOT");
    // Atomically claim the voucher before granting any service.
    const claim = await tx.voucher.updateMany({where: {id: voucher.id, status: "UNUSED"}, data: {status: "USED", usedAt: new Date()}});
    if (!claim.count) throw ApiError.conflict("Voucher has already been used");
    const customer = await tx.customer.create({data: {tenantId: router.tenantId, fullName: "Voucher guest", phone: "unknown", status: "ACTIVE"}});
    const account = await createAccount(tx, {tenantId: router.tenantId, customerId: customer.id, routerId: router.id,
      packageId: voucher.packageId, mode: "HOTSPOT", portalToken: token});
    await creditAccess(tx, account.id, voucher.package.validityMinutes!);
  });
  res.status(201).json({data: {message: "Voucher redeemed. Preparing your internet access."}});
}));

hotspotRouter.post("/:routerId/status", hotspotStatusLimiter, asyncHandler(async (req, res) => {
  const {token} = z.object({token: tokenSchema}).parse(req.body);
  const a = await prisma.accessAccount.findFirst({where: {routerId: req.params.routerId, portalTokenHash: tokenHash(token), mode: "HOTSPOT"}, include: {...accountInclude, payments: {take: 1, orderBy: {createdAt: "desc"}}}});
  res.set("Cache-Control", "no-store");
  if (!a) {res.json({data: {state: "NOT_FOUND"}}); return;}
  const ready = shouldEnable(a, new Date()) && a.enabledOnRouter && !a.syncError;
  const state = ready ? "READY" : a.expiresAt ? (shouldEnable(a, new Date()) ? "PROVISIONING" : "EXPIRED") :
    a.payments[0]?.status === "FAILED" ? "FAILED" : a.payments.length ? "PAYMENT_PENDING" : "WAITING";
  res.json({data: {state, simulated:isSimulatedRouter(a.router.host), expiresAt: a.expiresAt, ...(state === "PAYMENT_PENDING" ? {authorizationUrl:checkoutUrl(a.payments[0]?.paystackAuthorizationUrl)} : {}), ...(ready ? {username: a.username, password: decryptSecret(a.passwordEnc), loginUrl: a.router.hotspotLoginUrl} : {})}});
}));
