import { Router } from "express";
import { z } from "zod";
import { createHash, createHmac, timingSafeEqual } from "crypto";
import jwt from "jsonwebtoken";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { asyncHandler, ApiError } from "../../utils/apiError";
import { authLimiter, paymentLimiter } from "../../middleware/rateLimiter";
import { decryptSecret } from "../../utils/crypto";
import { accountInclude } from "./access.service";
import { validateRenewalPlan, shouldEnable } from "./access.policy";
import { normalizeMsisdn } from "../payments/mpesa.service";
import { startPaystack } from "../payments/paystack.service";
import { isSimulatedRouter } from "../routers/mikrotik.service";
import type { Prisma } from "@prisma/client";

export const renewalRouter = Router();
type Account = Prisma.AccessAccountGetPayload<{include:typeof accountInclude}>;
const invalid = () => ApiError.unauthorized("Phone number or connection password could not be verified on this network.");
const tokenKey = () => createHmac("sha256",env.jwt.accessSecret).update("sokoni-renewal-session-v1").digest();
const jwtOptions = {issuer:"sokoni-net",audience:"sokoni-renewal"};
const digest = (s:string) => createHash("sha256").update(s).digest();
const isBillable = (a:Account) => a.mode==="PPPOE" && !a.suspended && a.customer.status==="ACTIVE" &&
  a.customer.tenantId===a.router.tenantId && ["ACTIVE","TRIAL"].includes(a.router.tenant.status);

async function lookup(routerId:string,phone:string,password:string) {
  const number = normalizeMsisdn(phone);
  if (!/^254[17]\d{8}$/.test(number)) throw invalid();
  // Exact canonical phone match within the selected ISP/router, including
  // legacy formatted numbers. Never disclose a match without the password.
  const ids = await prisma.$queryRaw<{id:string}[]>`SELECT a.id FROM access_accounts a
    JOIN customers c ON c.id = a."customerId"
    WHERE a."routerId" = ${routerId} AND a.mode = 'PPPOE'
      AND regexp_replace(c.phone,'[^0-9]','','g') IN (${number},${"0"+number.slice(3)},${number.slice(3)})
    LIMIT 21`;
  if (ids.length>20) throw invalid();
  const accounts = await prisma.accessAccount.findMany({where:{id:{in:ids.map(r=>r.id)},routerId},include:accountInclude});
  const given = digest(password);
  const matches = accounts.filter(a => {
    const valid = timingSafeEqual(given,digest(decryptSecret(a.passwordEnc)));
    return valid && isBillable(a) && normalizeMsisdn(a.customer.phone) === number;
  });
  if (matches.length!==1) throw invalid();
  return matches[0];
}

async function authenticate(routerId:string, token:string) {
  let id:string;
  try {
    const claims = jwt.verify(token,tokenKey(),{...jwtOptions,algorithms:["HS256"]});
    if (typeof claims==="string" || claims.router!==routerId || typeof claims.sub!=="string") throw invalid();
    id=claims.sub;
  } catch { throw invalid(); }
  const a = await prisma.accessAccount.findFirst({where:{id,routerId},include:accountInclude});
  if(!a || !isBillable(a)) throw invalid();
  return a;
}

async function summary(a:Account,paymentId?:string) {
  const candidates=await prisma.package.findMany({where:{tenantId:a.customer.tenantId,isActive:true,authMode:{in:["PPPOE","BOTH"]},
    downloadSpeedKbps:a.package.downloadSpeedKbps,uploadSpeedKbps:a.package.uploadSpeedKbps,deviceLimit:1},
    orderBy:[{sortOrder:"asc"},{price:"asc"}],take:100});
  const plans=candidates.filter(p=>{try{validateRenewalPlan(a.package,p);return true;}catch{return false;}})
    .map(p=>({id:p.id,name:p.name,price:p.price,validityMinutes:p.validityMinutes,downloadSpeedKbps:p.downloadSpeedKbps,uploadSpeedKbps:p.uploadSpeedKbps}));
  const payment=await prisma.payment.findFirst({where:{accessAccountId:a.id,tenantId:a.customer.tenantId,method:"PAYSTACK",
    ...(paymentId?{id:paymentId}:{status:{in:["PENDING","PROCESSING"]}})},
    orderBy:{createdAt:"desc"},select:{id:true,amount:true,status:true,accessPackageId:true}});
  const active=shouldEnable(a,new Date());
  const ready=active && a.enabledOnRouter && !a.renewalOnlyOnRouter && !a.syncError && a.lastSyncedAt!==null;
  return {plans,assignedPlanId:a.packageId,expiresAt:a.expiresAt,active,ready,simulated:isSimulatedRouter(a.router.host),
    restricted:a.renewalOnlyOnRouter&&!a.syncError&&!active,payment,ispName:a.router.tenant.name};
}

const routerId = z.string().uuid();
const token = z.string().min(20).max(2000);
renewalRouter.get("/:routerId/info",asyncHandler(async (req,res)=>{
  const id=routerId.parse(req.params.routerId);
  const r=await prisma.router.findFirst({where:{id,vendor:"MIKROTIK",tenant:{status:{in:["ACTIVE","TRIAL"]}}},include:{tenant:true}});
  if(!r) throw ApiError.notFound("Renewal portal not configured");
  res.set("Cache-Control","no-store").json({data:{ispName:r.tenant.name,supportPhone:r.tenant.contactPhone,simulated:isSimulatedRouter(r.host)}});
}));
renewalRouter.post("/:routerId/lookup",authLimiter,asyncHandler(async (req,res)=>{
  const id=routerId.parse(req.params.routerId);
  const {phone,password}=z.object({phone:z.string().min(9).max(32),password:z.string().min(1).max(100)}).parse(req.body);
  const a=await lookup(id,phone,password);
  const session=jwt.sign({router:id},tokenKey(),{...jwtOptions,algorithm:"HS256",subject:a.id,expiresIn:"1h"});
  res.set("Cache-Control","no-store").json({data:{token:session,...await summary(a)}});
}));
renewalRouter.post("/:routerId/status",asyncHandler(async (req,res)=>{
  const id=routerId.parse(req.params.routerId);
  const input=z.object({token,paymentId:z.string().uuid().optional()}).parse(req.body);
  const a=await authenticate(id,input.token);
  res.set("Cache-Control","no-store").json({data:await summary(a,input.paymentId)});
}));
renewalRouter.post("/:routerId/checkout",paymentLimiter,asyncHandler(async (req,res)=>{
  const id=routerId.parse(req.params.routerId);
  const {token:session,packageId,email}=z.object({token,packageId:z.string().min(1).max(100),email:z.string().email().max(254)}).parse(req.body);
  const a=await authenticate(id,session);
  res.set("Cache-Control","no-store").status(202).json({data:await startPaystack(a.id,a.customer.tenantId,email,"renewal",packageId)});
}));
