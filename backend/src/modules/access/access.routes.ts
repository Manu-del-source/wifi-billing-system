import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { requireAuth, requireRole, scopeToTenant } from "../../middleware/auth";
import { asyncHandler, ApiError } from "../../utils/apiError";
import { decryptSecret } from "../../utils/crypto";
import { recordAudit } from "../../middleware/auditLog";
import { accountInclude, createAccount, publicAccount } from "./access.service";

export const accessRouter = Router();
accessRouter.use(requireAuth, requireRole("SUPER_ADMIN", "ADMIN", "TECHNICIAN", "CASHIER"));
const schema = z.object({customerId: z.string().uuid(), routerId: z.string().uuid(), packageId: z.string().min(1), mode: z.enum(["HOTSPOT", "PPPOE"])});

accessRouter.get("/", asyncHandler(async (req, res) => {
  const tenantId = scopeToTenant(req);
  const accounts = await prisma.accessAccount.findMany({
    where: tenantId ? {customer: {tenantId}} : {}, include: accountInclude, orderBy: {createdAt: "desc"}, take: 200,
  });
  res.json({data: accounts.map(publicAccount)});
}));

accessRouter.post("/", requireRole("SUPER_ADMIN", "ADMIN", "TECHNICIAN"), asyncHandler(async (req, res) => {
  const input = schema.parse(req.body);
  const tenantId = scopeToTenant(req) ?? z.string().uuid().parse(req.body.tenantId);
  const account = await prisma.$transaction(tx => createAccount(tx, {...input, tenantId}));
  await recordAudit(req, {action: "access.create", entityType: "AccessAccount", entityId: account.id});
  res.set("Cache-Control", "no-store").status(201).json({data: {id: account.id, username: account.username, password: decryptSecret(account.passwordEnc)}});
}));

accessRouter.post("/:id/credentials", requireRole("SUPER_ADMIN", "ADMIN", "TECHNICIAN"), asyncHandler(async (req, res) => {
  const tenantId = scopeToTenant(req);
  const a = await prisma.accessAccount.findFirst({where: {id: req.params.id, ...(tenantId ? {customer: {tenantId}} : {})}});
  if (!a) throw ApiError.notFound("Access account not found");
  await recordAudit(req, {action: "access.credentials_view", entityType: "AccessAccount", entityId: a.id});
  res.set("Cache-Control", "no-store").json({data: {username: a.username, password: decryptSecret(a.passwordEnc)}});
}));

accessRouter.post("/:id/suspend", requireRole("SUPER_ADMIN", "ADMIN"), asyncHandler(async (req, res) => {
  const tenantId = scopeToTenant(req);
  const {suspended} = z.object({suspended: z.boolean()}).parse(req.body);
  const result = await prisma.accessAccount.updateMany({where: {id: req.params.id, ...(tenantId ? {customer: {tenantId}} : {})}, data: {suspended, nextSyncAt: new Date()}});
  if (!result.count) throw ApiError.notFound("Access account not found");
  await recordAudit(req, {action: suspended ? "access.suspend" : "access.resume", entityType: "AccessAccount", entityId: req.params.id});
  res.json({success: true});
}));
