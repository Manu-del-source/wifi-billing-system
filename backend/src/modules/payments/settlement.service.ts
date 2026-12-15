import { AccessAccount, Package, Payment, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../utils/apiError";
import { validatePlan } from "../access/access.policy";
import { creditAccess } from "../access/access.service";
import * as mpesa from "./mpesa.service";

type Billable = AccessAccount & {package: Package; customer: {tenantId: string; status:string}};
export async function startStk(account: Billable, phone: string) {
  if (process.env.NODE_ENV === "production" && process.env.MPESA_TENANT_ID !== account.customer.tenantId)
    throw ApiError.badRequest("M-Pesa is not configured for this ISP");
  if (account.suspended || account.customer.status !== "ACTIVE") throw ApiError.conflict("Activate the customer and connection before billing");
  validatePlan(account.package, account.mode);
  const msisdn = mpesa.normalizeMsisdn(phone);
  if (!/^254[17]\d{8}$/.test(msisdn)) throw ApiError.badRequest("Enter a valid Kenyan mobile number");
  const amount = Number(account.package.price);
  if (!Number.isSafeInteger(amount) || amount <= 0) throw ApiError.badRequest("M-Pesa STK requires a positive whole-KES package price");
  const intent = await prisma.payment.create({data: {
    tenantId: account.customer.tenantId, customerId: account.customerId, accessAccountId: account.id,
    accessMinutes: account.package.validityMinutes, method: "MPESA_STK", status: "PROCESSING", amount, mpesaPhoneNumber: msisdn,
  }});
  // If the transport times out after Safaricom accepted the request, retain
  // the processing intent for operator reconciliation instead of retrying it
  // blindly and risking a second charge.
  const response = await mpesa.initiateStkPush({phone: msisdn, amount, accountReference: intent.id.replace(/-/g,"").slice(0,12), transactionDesc: account.package.name});
  if (String(response.ResponseCode) !== "0" || !response.CheckoutRequestID || !response.MerchantRequestID) {
    await prisma.payment.update({where: {id: intent.id},data:{status:"FAILED"}});
    throw new ApiError(502, "M-Pesa did not accept the payment request");
  }
  return prisma.payment.update({where:{id:intent.id}, data:{status:"PENDING",
    mpesaCheckoutRequestId: response.CheckoutRequestID, mpesaMerchantRequestId: response.MerchantRequestID,
    nextVerificationAt: new Date(Date.now() + 30_000),
  }});
}

// Compare-and-set payment and subscription credit are one database transaction.
// A duplicated callback or an approval race cannot credit an account twice.
export async function completePayment(id: string, patch: Prisma.PaymentUpdateManyMutationInput = {}, allowFailedPaystack = false) {
  return prisma.$transaction(async tx => {
    const p = await tx.payment.findUniqueOrThrow({where: {id}});
    if (!p.accessAccountId || !p.accessMinutes) throw ApiError.conflict("Payment is not linked to a billable access account");
    const result = await tx.payment.updateMany({where: {id, status: {in: allowFailedPaystack && p.method === "PAYSTACK" ? ["PENDING", "PROCESSING", "FAILED"] : ["PENDING", "PROCESSING"]}}, data: {...patch, status: "COMPLETED", nextVerificationAt: null}});
    if (!result.count) return false;
    await creditAccess(tx, p.accessAccountId, p.accessMinutes, p.id, p.accessPackageId);
    return true;
  });
}

export async function verifyStk(payment: Payment, callback?: ReturnType<typeof mpesa.parseStkCallback>, query = mpesa.queryStkStatus) {
  if (!payment.mpesaCheckoutRequestId || !["PENDING", "PROCESSING"].includes(payment.status)) return;
  // Checkout ID is not authentication. Ask Daraja directly before accepting
  // any callback, including failure callbacks.
  const result = await query(payment.mpesaCheckoutRequestId);
  if (String(result.ResponseCode) !== "0" || result.CheckoutRequestID !== payment.mpesaCheckoutRequestId ||
      result.MerchantRequestID !== payment.mpesaMerchantRequestId) return;
  const code = String(result.ResultCode);
  if (code === "0") {
    const receipt = callback && callback.success && callback.merchantRequestId === payment.mpesaMerchantRequestId &&
      Number(callback.amount) === Number(payment.amount) &&
      mpesa.normalizeMsisdn(callback.phoneNumber ?? "") === payment.mpesaPhoneNumber
      ? callback.mpesaReceiptNumber : undefined;
    await completePayment(payment.id, {mpesaResultCode: 0, mpesaResultDesc: "Verified by Daraja STK query", ...(receipt ? {mpesaReceiptNumber: receipt} : {})});
  } else if (["1032", "1037", "1", "2001"].includes(code)) {
    await prisma.payment.updateMany({where: {id: payment.id, status: "PENDING"}, data: {status: "FAILED", nextVerificationAt: null, mpesaResultCode: Number(code)}});
  }
}

export async function verifyDuePayments() {
  const due = await prisma.payment.findMany({where: {method: "MPESA_STK", status: "PENDING", nextVerificationAt: {lte: new Date()}}, take: 20, orderBy: {nextVerificationAt: "asc"}});
  await Promise.allSettled(due.map(async p => {
    // Retry after downtime or a missed callback, without hammering Daraja.
    await prisma.payment.updateMany({where: {id: p.id, status: "PENDING"}, data: {nextVerificationAt: new Date(Date.now() + 120_000)}});
    await verifyStk(p);
  }));
}
