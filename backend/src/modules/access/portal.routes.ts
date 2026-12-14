import { Router } from "express";
import { z } from "zod";
import { timingSafeEqual } from "crypto";
import { prisma } from "../../config/prisma";
import { asyncHandler, ApiError } from "../../utils/apiError";
import { authLimiter, paymentLimiter } from "../../middleware/rateLimiter";
import { decryptSecret } from "../../utils/crypto";
import { accountInclude, publicAccount } from "./access.service";
import { startPaystack } from "../payments/paystack.service";
export const portalRouter = Router();

const credentials = z.object({username: z.string().min(1).max(100), password: z.string().min(1).max(100)});
async function authenticate(body: unknown) {
  const input = credentials.parse(body);
  const account = await prisma.accessAccount.findUnique({where: {username: input.username}, include: accountInclude});
  const given = Buffer.from(input.password);
  const expected = account ? Buffer.from(decryptSecret(account.passwordEnc)) : Buffer.alloc(24, 1);
  if (!account || given.length !== expected.length || !timingSafeEqual(given, expected)) throw ApiError.unauthorized("Invalid connection credentials");
  return account;
}

portalRouter.post("/lookup", authLimiter, asyncHandler(async (req, res) => {
  const a = await authenticate(req.body);
  const payments = await prisma.payment.findMany({where: {accessAccountId:a.id}, orderBy: {createdAt:"desc"}, take: 20, select:{id:true, amount:true, status:true, method:true, createdAt:true, mpesaReceiptNumber:true,externalReference:true}});
  res.set("Cache-Control","no-store").json({data: {...publicAccount(a), payments}});
}));

portalRouter.post("/renew", authLimiter, paymentLimiter, asyncHandler(async (req, res) => {
  const a = await authenticate(req.body);
  const {email} = z.object({email:z.string().email().max(254)}).parse(req.body);
  if (a.suspended || a.customer.status !== "ACTIVE" || !["ACTIVE","TRIAL"].includes(a.router.tenant.status))
    throw ApiError.forbidden("Contact your ISP before renewing this connection");
  res.status(202).json({data:await startPaystack(a.id,a.customer.tenantId,email,"portal")});
}));
