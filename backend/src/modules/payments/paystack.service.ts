import axios from "axios";
import { createHmac, timingSafeEqual, randomUUID } from "crypto";
import { Payment, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../utils/apiError";
import { lockAccount } from "../access/access.service";
import { validatePlan, validateRenewalPlan } from "../access/access.policy";
import { completePayment } from "./settlement.service";
import { logger } from "../../utils/logger";

export function config() {
  const key = process.env.PAYSTACK_SECRET_KEY || "";
  const mode = process.env.PAYSTACK_MODE || "test";
  if (!["test", "live"].includes(mode) || !key.startsWith(`sk_${mode}_`) ||
      !process.env.PAYSTACK_TENANT_ID || (process.env.NODE_ENV === "production" && mode !== "live") ||
      (process.env.ROUTER_SIMULATOR === "true" && mode === "live")) {
    throw ApiError.badRequest("Paystack is not configured for this environment");
  }
  const origin = new URL(process.env.PAYSTACK_RETURN_ORIGIN || "http://localhost:8080");
  if (origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash ||
      (origin.protocol !== "https:" && !(mode === "test" && origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname)))) {
    throw ApiError.badRequest("Configure a trusted Paystack return origin");
  }
  return {key, mode, tenantId: process.env.PAYSTACK_TENANT_ID, origin: origin.origin};
}

export function minorAmount(amount: Prisma.Decimal): number {
  const minor = amount.mul(100);
  if (!minor.isInteger() || !minor.gt(0) || !Number.isSafeInteger(minor.toNumber()))
    throw ApiError.badRequest("Invalid package price");
  return minor.toNumber();
}

export function checkoutUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  try {
    const url = new URL(value);
    if (url.origin === "https://checkout.paystack.com" && !url.username && !url.password) return url.href;
  } catch { /* invalid checkout response */ }
}

const api = (key: string) => axios.create({baseURL: "https://api.paystack.co", timeout: 15000,
  maxRedirects: 0, headers: {Authorization: `Bearer ${key}`}});

type ReturnPage = "staff" | "portal" | "hotspot" | "renewal";
type InitParams = {email:string;amount:number;currency:string;reference:string|null;callback_url:string};
async function initialize(key:string,payload:InitParams) {
  return (await api(key).post("/transaction/initialize",payload)).data;
}
export async function startPaystack(accountId: string, tenantId: string, email: string, page: ReturnPage, renewalPackageId?:string, init=initialize) {
  const cfg = config();
  if (cfg.tenantId !== tenantId) throw ApiError.badRequest("Paystack is not configured for this ISP");
  const {payment, routerId, fresh} = await prisma.$transaction(async tx => {
    const a = await lockAccount(tx, accountId);
    if (a.customer.tenantId !== tenantId || a.router.tenantId !== tenantId ||
        !["ACTIVE","TRIAL"].includes(a.customer.tenant.status) || a.suspended || a.customer.status !== "ACTIVE") {
      throw ApiError.forbidden("Connection cannot be billed");
    }
    let plan = a.package;
    if (page === "renewal") {
      if (!renewalPackageId || a.mode !== "PPPOE") throw ApiError.badRequest("Invalid PPPoE renewal");
      const selected = await tx.package.findFirst({where:{id:renewalPackageId,tenantId}});
      if (!selected) throw ApiError.badRequest("Renewal package is no longer available");
      validateRenewalPlan(a.package,selected);
      plan = selected;
    } else validatePlan(plan,a.mode);
    if (page === "hotspot" && a.mode !== "HOTSPOT") throw ApiError.badRequest("Invalid hotspot connection");
    minorAmount(plan.price);
    const pending = await tx.payment.findFirst({where:{accessAccountId: a.id, method:"PAYSTACK",
      status:{in:["PENDING","PROCESSING"]}}, orderBy:{createdAt:"desc"}});
    if (pending) {
      if (pending.paystackMode !== cfg.mode) throw ApiError.conflict("An earlier payment needs reconciliation");
      if (page === "renewal" && (pending.accessPackageId ?? a.packageId) !== plan.id)
        throw ApiError.conflict("A different package payment is pending. Check its status before starting another checkout.");
      return {payment:pending, routerId:a.routerId, fresh:false};
    }
    const payment = await tx.payment.create({data:{
      tenantId, customerId:a.customerId, accessAccountId:a.id, accessMinutes:plan.validityMinutes, accessPackageId:plan.id,
      amount:plan.price, currency:"KES", method:"PAYSTACK", status:"PROCESSING",
      paystackReference:`sn-${randomUUID()}`, paystackMode:cfg.mode,
      nextVerificationAt:new Date(Date.now()+30_000),
    }});
    return {payment, routerId:a.routerId, fresh:true};
  });
  if (!fresh) {
    const url = checkoutUrl(payment.paystackAuthorizationUrl);
    if (!url) throw ApiError.conflict("Earlier checkout is still being reconciled. Contact the ISP if it remains pending.");
    return {paymentId:payment.id, authorizationUrl:url};
  }
  const callback = new URL(page === "staff" ? "/payments" : page === "portal" ? "/portal" : page === "renewal" ? "/renew" : "/hotspot/login", cfg.origin);
  if (page === "hotspot" || page === "renewal") callback.searchParams.set("router",routerId);
  let result;
  try {
    result = await init(cfg.key,{
      email, amount:minorAmount(payment.amount), currency:"KES", reference:payment.paystackReference, callback_url:callback.href,
    });
  } catch (err) {
    // A timeout or 5xx can mean Paystack already accepted this reference.
    // Keep it pending and verify rather than creating a second charge.
    throw new ApiError(502,"Checkout could not be confirmed. The payment will be reconciled; do not pay again yet.");
  }
  const url = checkoutUrl(result?.data?.authorization_url);
  if (result?.status !== true || result?.data?.reference !== payment.paystackReference || !url)
    throw new ApiError(502,"Paystack checkout response could not be confirmed");
  await prisma.payment.updateMany({where:{id:payment.id,status:"PROCESSING"},data:{status:"PENDING",paystackAuthorizationUrl:url}});
  return {paymentId:payment.id, authorizationUrl:url};
}

export type Verification = { status?: boolean; data?: {reference?:string; status?:string; amount?:number; currency?:string; domain?:string; channel?:string} };
async function query(reference: string): Promise<Verification> {
  return (await api(config().key).get(`/transaction/verify/${encodeURIComponent(reference)}`)).data;
}

export async function verifyPaystack(payment: Payment, verify = query) {
  const cfg = config();
  if (payment.method !== "PAYSTACK" || payment.tenantId !== cfg.tenantId ||
      !payment.paystackReference || payment.paystackMode !== cfg.mode) return;
  const response = await verify(payment.paystackReference);
  const data = response.data;
  if (response.status !== true || !data || data.reference !== payment.paystackReference ||
      data.domain !== payment.paystackMode || data.currency !== payment.currency || data.amount !== minorAmount(payment.amount)) return;
  if (data.status === "success") {
    await completePayment(payment.id,{externalReference:payment.paystackReference,paystackChannel:data.channel?.slice(0,40),paystackAuthorizationUrl:null},true);
  } else if (data.status === "failed" || data.status === "abandoned") {
    await prisma.payment.updateMany({where:{id:payment.id,status:{in:["PENDING","PROCESSING","FAILED"]}},data:{status:"FAILED",nextVerificationAt:null,paystackAuthorizationUrl:null}});
  } else if (data.status === "reversed") {
    // Record reversal; do not guess how much current time to revoke when
    // several payments contributed to the expiry. Administrator reviews it.
    await prisma.payment.updateMany({where:{id:payment.id,status:{in:["PENDING","PROCESSING","COMPLETED","FAILED"]}},data:{status:"REVERSED",nextVerificationAt:null,paystackAuthorizationUrl:null}});
  }
}

export async function verifyDuePaystackPayments() {
  if (!process.env.PAYSTACK_SECRET_KEY) return;
  const cfg = config();
  const now = new Date();
  const due = await prisma.payment.findMany({where:{method:"PAYSTACK",tenantId:cfg.tenantId,paystackMode:cfg.mode,
    nextVerificationAt:{lte:now}},take:20,orderBy:{nextVerificationAt:"asc"}});
 await Promise.allSettled(due.map(async p => {
    const claim = await prisma.payment.updateMany({where:{id:p.id,nextVerificationAt:{lte:now}},data:{nextVerificationAt:new Date(Date.now()+120_000)}});
    if (!claim.count) return;
    try {
      await verifyPaystack(p);
      // A completed transaction can be rechecked by webhook for reversals.
      if (p.status === "COMPLETED") await prisma.payment.updateMany({where:{id:p.id,status:"COMPLETED",nextVerificationAt:{gt:now}},data:{nextVerificationAt:null}});
    } catch { logger.warn("Paystack verification failed; retry scheduled",{paymentId:p.id}); }
  }));
}

function matches(actual: string, expected: string) {
  return /^[a-f0-9]{128}$/i.test(actual) && timingSafeEqual(Buffer.from(actual,"hex"),Buffer.from(expected,"hex"));
}

/** Authenticate untouched body bytes. New signature format takes precedence. */
export function verifySignature(raw: Buffer, modern?: string, legacy?: string, now = Date.now()) {
  const cfg = config();
  const secret = process.env.PAYSTACK_WEBHOOK_SECRET;
  if (modern !== undefined || secret) {
    if (!secret || !modern) return false;
    const entries = modern.split(",").map(part=>part.trim());
    const timestamps = entries.filter(part=>part.startsWith("t="));
    if (timestamps.length !== 1) return false;
    const t = timestamps[0].slice(2);
    if (!/^\d{10}$/.test(t) || Math.abs(Math.floor(now/1000)-Number(t))>300) return false;
    const expected = createHmac("sha512",secret).update(t+".").update(raw).digest("hex");
    return entries.filter(part=>part.startsWith("v1=")).some(part => {
      const match = /^v1=whk_[^:]+:([a-f0-9]{128})$/i.exec(part);
      return !!match && matches(match[1],expected);
    });
  }
  return !!legacy && matches(legacy,createHmac("sha512",cfg.key).update(raw).digest("hex"));
}

export async function enqueueWebhook(raw: Buffer, modern?: string, legacy?: string) {
  if (!verifySignature(raw,modern,legacy)) throw ApiError.unauthorized("Invalid Paystack signature");
  let payload;
  try {payload=JSON.parse(raw.toString("utf8"));} catch {throw ApiError.badRequest("Invalid webhook body");}
  const reference = payload?.data?.reference;
  if (typeof reference !== "string" || !/^sn-[a-f0-9-]{36}$/.test(reference)) return;
  const cfg = config();
  await prisma.payment.updateMany({where:{method:"PAYSTACK",paystackReference:reference,tenantId:cfg.tenantId,paystackMode:cfg.mode,
    status:{in:["PENDING","PROCESSING","FAILED","COMPLETED"]}},data:{nextVerificationAt:new Date()}});
}
