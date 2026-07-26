import { Router } from "express";
import { z } from "zod";
import dayjs from "dayjs";
import { PaymentMethod } from "@prisma/client";
import { prisma } from "@/config/prisma";
import { asyncHandler, ApiError } from "@/utils/apiError";
import { requireAuth, requireRole, scopeToTenant } from "@/middleware/auth";
import { recordAudit } from "@/middleware/auditLog";
import { paymentLimiter } from "@/middleware/rateLimiter";
import * as mpesa from "./mpesa.service";
import { getIo } from "@/sockets";
import { queueNotification } from "@/modules/notifications/notifications.service";

export const paymentsRouter = Router();

const stkSchema = z.object({
  customerId: z.string().uuid(),
  packageId: z.string().uuid(),
  phone: z.string().min(9),
});

/**
 * @openapi
 * /api/payments/mpesa/stk-push:
 *   post:
 *     summary: Initiate an M-Pesa STK Push for a package purchase
 *     tags: [Payments]
 */
paymentsRouter.post(
  "/mpesa/stk-push",
  requireAuth,
  paymentLimiter,
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req) ?? req.body.tenantId;
    if (!tenantId) throw ApiError.badRequest("tenantId is required");
    const body = stkSchema.parse(req.body);

    const [customer, pkg] = await Promise.all([
      prisma.customer.findFirst({ where: { id: body.customerId, tenantId } }),
      prisma.package.findFirst({ where: { id: body.packageId, tenantId } }),
    ]);
    if (!customer) throw ApiError.notFound("Customer not found");
    if (!pkg) throw ApiError.notFound("Package not found");

    const stkResponse = await mpesa.initiateStkPush({
      phone: body.phone,
      amount: Number(pkg.price),
      accountReference: customer.phone,
      transactionDesc: pkg.name,
    });

    const payment = await prisma.payment.create({
      data: {
        tenantId,
        customerId: customer.id,
        method: PaymentMethod.MPESA_STK,
        status: "PENDING",
        amount: pkg.price,
        mpesaCheckoutRequestId: stkResponse.CheckoutRequestID,
        mpesaMerchantRequestId: stkResponse.MerchantRequestID,
        mpesaPhoneNumber: mpesa.normalizeMsisdn(body.phone),
        narration: `STK push for package ${pkg.name}`,
      },
    });

    // Stash the intended package on the payment record via a note so the
    // callback handler knows what to activate once Safaricom confirms.
    await prisma.auditLog.create({
      data: {
        tenantId,
        action: "payment.stk_initiated",
        entityType: "Payment",
        entityId: payment.id,
        metadata: { packageId: pkg.id, checkoutRequestId: stkResponse.CheckoutRequestID },
      },
    });

    res.status(202).json({
      data: { paymentId: payment.id, checkoutRequestId: stkResponse.CheckoutRequestID, customerMessage: stkResponse.CustomerMessage },
    });
  })
);

/**
 * Public webhook — Safaricom posts the STK push result here. No auth header
 * is available from Daraja, so this route must stay outside requireAuth;
 * integrity instead relies on the unguessable CheckoutRequestID plus the
 * tenant-specific callback URL path.
 */
paymentsRouter.post(
  "/mpesa/callback",
  asyncHandler(async (req, res) => {
    // Always acknowledge Safaricom immediately to avoid webhook retries,
    // even if our own processing below fails.
    res.json({ ResultCode: 0, ResultDesc: "Accepted" });

    const parsed = mpesa.parseStkCallback(req.body);
    await prisma.webhookLog.create({
      data: { source: "mpesa", payload: req.body, processed: false },
    });

    const payment = await prisma.payment.findUnique({
      where: { mpesaCheckoutRequestId: parsed.checkoutRequestId },
    });
    if (!payment) return;

    if (!parsed.success) {
      await prisma.payment.update({
        where: { id: payment.id },
        data: { status: "FAILED", mpesaResultCode: parsed.resultCode, mpesaResultDesc: parsed.resultDesc },
      });
      return;
    }

    const packageLog = await prisma.auditLog.findFirst({
      where: { entityType: "Payment", entityId: payment.id, action: "payment.stk_initiated" },
    });
    const packageId = (packageLog?.metadata as { packageId?: string } | null)?.packageId;

    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: "COMPLETED",
        mpesaReceiptNumber: parsed.mpesaReceiptNumber,
        mpesaResultCode: parsed.resultCode,
        mpesaResultDesc: parsed.resultDesc,
      },
    });

    if (payment.customerId && packageId) {
      const pkg = await prisma.package.findUnique({ where: { id: packageId } });
      if (pkg) {
        const expiresAt = pkg.validityMinutes
          ? dayjs().add(pkg.validityMinutes, "minute").toDate()
          : dayjs().add(30, "day").toDate();
        await prisma.subscription.create({
          data: { customerId: payment.customerId, packageId: pkg.id, paymentId: payment.id, expiresAt },
        });

        const customer = await prisma.customer.findUnique({ where: { id: payment.customerId } });
        if (customer) {
          await queueNotification({
            tenantId: payment.tenantId,
            customerId: customer.id,
            channel: "SMS",
            recipient: customer.phone,
            templateKey: "payment_confirmation",
            message: `Payment of KES ${payment.amount} confirmed. Your ${pkg.name} package is now active. Receipt: ${parsed.mpesaReceiptNumber}`,
          });
        }
      }
    }

    getIo()?.to(`tenant:${payment.tenantId}`).emit("payment:completed", { paymentId: payment.id });
  })
);

/** Manual/cash payment recording by a cashier — requires approval to complete. */
const manualSchema = z.object({
  customerId: z.string().uuid(),
  packageId: z.string().uuid().optional(),
  amount: z.number().positive(),
  method: z.enum(["CASH", "BANK_TRANSFER", "MANUAL"]),
  narration: z.string().optional(),
});

paymentsRouter.post(
  "/manual",
  requireAuth,
  requireRole("SUPER_ADMIN", "ADMIN", "CASHIER"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req) ?? req.body.tenantId;
    if (!tenantId) throw ApiError.badRequest("tenantId is required");
    const body = manualSchema.parse(req.body);

    const payment = await prisma.payment.create({
      data: {
        tenantId,
        customerId: body.customerId,
        method: body.method as PaymentMethod,
        status: "PENDING",
        amount: body.amount,
        narration: body.narration,
      },
    });
    await recordAudit(req, { action: "payment.manual_record", entityType: "Payment", entityId: payment.id });
    res.status(201).json({ data: payment });
  })
);

paymentsRouter.post(
  "/:id/approve",
  requireAuth,
  requireRole("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const payment = await prisma.payment.findFirst({
      where: { id: req.params.id, ...(tenantId ? { tenantId } : {}) },
    });
    if (!payment) throw ApiError.notFound("Payment not found");
    if (payment.status !== "PENDING") throw ApiError.conflict("Only pending payments can be approved");

    const updated = await prisma.payment.update({
      where: { id: payment.id },
      data: { status: "COMPLETED", approvedById: req.auth!.userId },
    });
    await recordAudit(req, { action: "payment.approve", entityType: "Payment", entityId: updated.id });
    res.json({ data: updated });
  })
);

paymentsRouter.post(
  "/:id/refund",
  requireAuth,
  requireRole("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const payment = await prisma.payment.findFirst({
      where: { id: req.params.id, ...(tenantId ? { tenantId } : {}) },
    });
    if (!payment) throw ApiError.notFound("Payment not found");
    if (payment.status !== "COMPLETED") throw ApiError.conflict("Only completed payments can be refunded");

    const updated = await prisma.payment.update({ where: { id: payment.id }, data: { status: "REFUNDED" } });
    await recordAudit(req, { action: "payment.refund", entityType: "Payment", entityId: updated.id });
    res.json({ data: updated });
  })
);

paymentsRouter.get(
  "/",
  requireAuth,
  requireRole("SUPER_ADMIN", "ADMIN", "CASHIER"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const { status, method, page = "1", pageSize = "25" } = req.query as Record<string, string>;
    const take = Math.min(parseInt(pageSize, 10) || 25, 100);
    const skip = (parseInt(page, 10) - 1) * take;

    const where = {
      ...(tenantId ? { tenantId } : {}),
      ...(status ? { status: status as never } : {}),
      ...(method ? { method: method as never } : {}),
    };

    const [payments, total] = await Promise.all([
      prisma.payment.findMany({ where, include: { customer: true }, orderBy: { createdAt: "desc" }, skip, take }),
      prisma.payment.count({ where }),
    ]);
    res.json({ data: payments, meta: { total, page: Number(page), pageSize: take } });
  })
);
