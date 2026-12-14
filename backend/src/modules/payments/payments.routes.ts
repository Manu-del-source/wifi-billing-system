import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { asyncHandler, ApiError } from "../../utils/apiError";
import { requireAuth, requireRole, scopeToTenant } from "../../middleware/auth";
import { recordAudit } from "../../middleware/auditLog";
import { paymentLimiter, callbackLimiter } from "../../middleware/rateLimiter";
import { validatePlan } from "../access/access.policy";
import * as mpesa from "./mpesa.service";
import { startPaystack } from "./paystack.service";
import { startStk, completePayment, verifyStk } from "./settlement.service";

export const paymentsRouter = Router();
const staff = requireRole("SUPER_ADMIN", "ADMIN", "CASHIER");

paymentsRouter.post("/paystack/checkout", requireAuth, staff, paymentLimiter, asyncHandler(async (req,res) => {
  const {accountId,email} = z.object({accountId:z.string().uuid(),email:z.string().email().max(254)}).parse(req.body);
  const tenantId = scopeToTenant(req);
  const a = await prisma.accessAccount.findFirst({where:{id:accountId,...(tenantId?{customer:{tenantId}}:{})},include:{customer:true}});
  if (!a) throw ApiError.notFound("Access account not found");
  res.status(202).json({data:await startPaystack(a.id,a.customer.tenantId,email,"staff")});
}));

paymentsRouter.post("/mpesa/stk-push", requireAuth, staff, paymentLimiter, asyncHandler(async (req, res) => {
  const {accountId, phone} = z.object({accountId: z.string().uuid(), phone: z.string().min(9).max(20)}).parse(req.body);
  const tenantId = scopeToTenant(req);
  const a = await prisma.accessAccount.findFirst({where: {id: accountId, ...(tenantId ? {customer: {tenantId}} : {})}, include: {customer: true, package: true}});
  if (!a) throw ApiError.notFound("Access account not found");
  const payment = await startStk(a, phone);
  res.status(202).json({data: {paymentId: payment.id, customerMessage: "M-Pesa request sent. Awaiting verified payment."}});
}));

paymentsRouter.post("/mpesa/callback", callbackLimiter, asyncHandler(async (req, res) => {
  const body = z.object({Body: z.object({stkCallback: z.object({
    MerchantRequestID: z.string(), CheckoutRequestID: z.string(), ResultCode: z.number(), ResultDesc: z.string(),
    CallbackMetadata: z.object({Item: z.array(z.object({Name: z.string(), Value: z.union([z.string(), z.number()]).optional()}))}).optional(),
  })})}).parse(req.body);
  const parsed = mpesa.parseStkCallback(body as mpesa.StkCallbackPayload);
  const payment = await prisma.payment.findUnique({where: {mpesaCheckoutRequestId: parsed.checkoutRequestId}});
  if (payment && payment.mpesaMerchantRequestId === parsed.merchantRequestId) {
    await verifyStk(payment, parsed);
  }
  res.json({ResultCode: 0, ResultDesc: "Accepted"});
}));

paymentsRouter.post("/manual", requireAuth, staff, asyncHandler(async (req, res) => {
  const {accountId, method, narration} = z.object({accountId: z.string().uuid(),
    method: z.enum(["CASH", "BANK_TRANSFER", "MANUAL"]), narration: z.string().max(500).optional()}).parse(req.body);
  const tenantId = scopeToTenant(req);
  const a = await prisma.accessAccount.findFirst({where: {id: accountId, ...(tenantId ? {customer: {tenantId}} : {})}, include: {customer: true, package: true}});
  if (!a) throw ApiError.notFound("Access account not found");
  if (a.suspended || a.customer.status !== "ACTIVE") throw ApiError.conflict("Activate the customer and connection before billing");
  validatePlan(a.package, a.mode);
  if (Number(a.package.price) <= 0) throw ApiError.badRequest("The package price must be positive");
  const p = await prisma.payment.create({data: {tenantId: a.customer.tenantId, customerId: a.customerId,
    accessAccountId: a.id, accessMinutes: a.package.validityMinutes, amount: a.package.price, method, narration}});
  await recordAudit(req, {action: "payment.manual_record", entityType: "Payment", entityId: p.id});
  res.status(201).json({data: p});
}));

paymentsRouter.post("/:id/approve", requireAuth, requireRole("SUPER_ADMIN", "ADMIN"), asyncHandler(async (req, res) => {
  const tenantId = scopeToTenant(req);
  const p = await prisma.payment.findFirst({where: {id: req.params.id, ...(tenantId ? {tenantId} : {})}});
  if (!p) throw ApiError.notFound("Payment not found");
  if (!["CASH", "BANK_TRANSFER", "MANUAL"].includes(p.method)) throw ApiError.conflict("Provider payments must be independently verified");
  if (!await completePayment(p.id, {approvedById: req.auth!.userId})) throw ApiError.conflict("Payment already processed");
  await recordAudit(req, {action: "payment.approve", entityType: "Payment", entityId: p.id});
  res.json({success: true});
}));

paymentsRouter.get("/", requireAuth, staff, asyncHandler(async (req, res) => {
  const tenantId = scopeToTenant(req);
  const {status, method, page = 1, pageSize = 25} = z.object({
    status: z.enum(["PENDING","PROCESSING","COMPLETED","FAILED","REVERSED","REFUNDED"]).optional(),
    method: z.enum(["PAYSTACK","MPESA_STK","MPESA_PAYBILL","MPESA_TILL","MPESA_B2C","MPESA_C2B","AIRTEL_MONEY","BANK_TRANSFER","CASH","WALLET","MANUAL"]).optional(),
    page: z.coerce.number().int().min(1).optional(), pageSize: z.coerce.number().int().min(1).max(100).optional(),
  }).parse(req.query);
  const where = {...(tenantId ? {tenantId} : {}), status, method};
  const [data, total] = await Promise.all([prisma.payment.findMany({where, include: {customer: {select: {fullName: true}}, accessAccount: {select: {username: true, mode: true}}}, orderBy: {createdAt: "desc"}, skip: (page-1)*pageSize, take: pageSize}), prisma.payment.count({where})]);
  res.json({data, meta: {total, page, pageSize}});
}));
