import axios from "axios";

import { env } from "../../config/env";
import { logger } from "../../utils/logger";

/**
 * Thin wrapper around Safaricom's Daraja API. Every ISP tenant can supply
 * its own shortcode/keys (see TenantSetting) — this module falls back to
 * the platform-level sandbox credentials in `.env` when a tenant hasn't
 * configured its own, which is convenient for local development.
 */

interface DarejaCredentials {
  consumerKey: string;
  consumerSecret: string;
  shortCode: string;
  passkey: string;
  callbackUrl: string;
}

function defaultCredentials(): DarejaCredentials {
  return {
    consumerKey: env.mpesa.consumerKey,
    consumerSecret: env.mpesa.consumerSecret,
    shortCode: env.mpesa.shortCode,
    passkey: env.mpesa.passkey,
    callbackUrl: env.mpesa.callbackUrl,
  };
}

async function getAccessToken(creds: DarejaCredentials): Promise<string> {
  if (!creds.consumerKey || !creds.consumerSecret || !creds.shortCode || !creds.passkey) throw new Error("Daraja credentials are not configured");
  const auth = Buffer.from(`${creds.consumerKey}:${creds.consumerSecret}`).toString("base64");
  const { data } = await axios.get(`${env.mpesa.baseUrl}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${auth}` }, timeout: 10000,
  });
  return data.access_token as string;
}

function buildPassword(shortCode: string, passkey: string, timestamp: string) {
  return Buffer.from(`${shortCode}${passkey}${timestamp}`).toString("base64");
}

/** Normalizes a Kenyan MSISDN to the 2547XXXXXXXX format Daraja expects. */
export function normalizeMsisdn(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("254")) return digits;
  if (digits.startsWith("0")) return `254${digits.slice(1)}`;
  if (digits.startsWith("7") || digits.startsWith("1")) return `254${digits}`;
  return digits;
}

interface StkPushParams {
  phone: string;
  amount: number;
  accountReference: string; // e.g. customer phone or invoice number
  transactionDesc: string;
  credentials?: DarejaCredentials;
}

/** Initiates an STK Push (Lipa na M-Pesa Online) prompt on the customer's phone. */
export async function initiateStkPush(params: StkPushParams) {
  const creds = params.credentials ?? defaultCredentials();
  const token = await getAccessToken(creds);
  const timestamp = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 19).replace(/[-T:]/g, "");
  const password = buildPassword(creds.shortCode, creds.passkey, timestamp);
  const msisdn = normalizeMsisdn(params.phone);

  const payload = {
    BusinessShortCode: creds.shortCode,
    Password: password,
    Timestamp: timestamp,
    TransactionType: "CustomerPayBillOnline",
    Amount: Math.round(params.amount),
    PartyA: msisdn,
    PartyB: creds.shortCode,
    PhoneNumber: msisdn,
    CallBackURL: creds.callbackUrl,
    AccountReference: params.accountReference.slice(0, 12),
    TransactionDesc: params.transactionDesc.slice(0, 13),
  };

  const { data } = await axios.post(`${env.mpesa.baseUrl}/mpesa/stkpush/v1/processrequest`, payload, {
    headers: { Authorization: `Bearer ${token}` }, timeout: 15000,
  });

  logger.info("STK push initiated", { checkoutRequestId: data.CheckoutRequestID });
  return data as {
    MerchantRequestID: string;
    CheckoutRequestID: string;
    ResponseCode: string;
    ResponseDescription: string;
    CustomerMessage: string;
  };
}

/** Queries the result of a previously-initiated STK push (useful for polling fallback). */
export async function queryStkStatus(checkoutRequestId: string, credentials?: DarejaCredentials) {
  const creds = credentials ?? defaultCredentials();
  const token = await getAccessToken(creds);
  const timestamp = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 19).replace(/[-T:]/g, "");
  const password = buildPassword(creds.shortCode, creds.passkey, timestamp);

  const { data } = await axios.post(
    `${env.mpesa.baseUrl}/mpesa/stkpushquery/v1/query`,
    {
      BusinessShortCode: creds.shortCode,
      Password: password,
      Timestamp: timestamp,
      CheckoutRequestID: checkoutRequestId,
    },
    { headers: { Authorization: `Bearer ${token}` }, timeout: 15000 }
  );
  return data;
}

/** Shape of the callback Safaricom POSTs to CallBackURL after an STK push resolves. */
export interface StkCallbackPayload {
  Body: {
    stkCallback: {
      MerchantRequestID: string;
      CheckoutRequestID: string;
      ResultCode: number;
      ResultDesc: string;
      CallbackMetadata?: {
        Item: Array<{ Name: string; Value: string | number }>;
      };
    };
  };
}

export function parseStkCallback(payload: StkCallbackPayload) {
  const cb = payload.Body.stkCallback;
  const items = cb.CallbackMetadata?.Item ?? [];
  const get = (name: string) => items.find((i) => i.Name === name)?.Value;

  return {
    merchantRequestId: cb.MerchantRequestID,
    checkoutRequestId: cb.CheckoutRequestID,
    resultCode: cb.ResultCode,
    resultDesc: cb.ResultDesc,
    success: cb.ResultCode === 0,
    amount: get("Amount") as number | undefined,
    mpesaReceiptNumber: get("MpesaReceiptNumber") as string | undefined,
    transactionDate: get("TransactionDate") as number | undefined,
    phoneNumber: get("PhoneNumber") ? String(get("PhoneNumber")) : undefined,
  };
}

/**
 * B2C payout (e.g. agent commissions, refunds). Requires the initiator
 * credentials to be configured — see TenantSetting / env.mpesa.initiatorName.
 */
export async function initiateB2C(params: {
  phone: string;
  amount: number;
  remarks: string;
  occasion?: string;
  credentials?: DarejaCredentials;
}) {
  const creds = params.credentials ?? defaultCredentials();
  const token = await getAccessToken(creds);

  const { data } = await axios.post(
    `${env.mpesa.baseUrl}/mpesa/b2c/v1/paymentrequest`,
    {
      InitiatorName: env.mpesa.initiatorName,
      SecurityCredential: env.mpesa.initiatorPasswordEnc, // pre-encrypted per Daraja spec
      CommandID: "BusinessPayment",
      Amount: Math.round(params.amount),
      PartyA: creds.shortCode,
      PartyB: normalizeMsisdn(params.phone),
      Remarks: params.remarks.slice(0, 100),
      QueueTimeOutURL: `${creds.callbackUrl}/timeout`,
      ResultURL: `${creds.callbackUrl}/b2c-result`,
      Occasion: params.occasion ?? "",
    },
    { headers: { Authorization: `Bearer ${token}` }, timeout: 15000 }
  );
  return data;
}
