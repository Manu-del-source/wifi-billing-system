import { Router } from "express";
import { z } from "zod";
import dayjs from "dayjs";
import { randomUUID } from "crypto";
import { prisma } from "@/config/prisma";
import { asyncHandler, ApiError } from "@/utils/apiError";
import { requireAuth, requireRole, scopeToTenant } from "@/middleware/auth";
import { recordAudit } from "@/middleware/auditLog";
import { generateCode } from "@/utils/crypto";

export const vouchersRouter = Router();
vouchersRouter.use(requireAuth);

const generateSchema = z.object({
  packageId: z.string().uuid(),
  quantity: z.number().int().min(1).max(5000),
  validDays: z.number().int().positive().optional(), // voucher usage window, not package validity
  codeLength: z.number().int().min(6).max(16).default(10),
});

/**
 * @openapi
 * /api/vouchers/generate:
 *   post:
 *     summary: Generate a batch of prepaid vouchers (scratch cards) for a package
 *     tags: [Vouchers]
 */
vouchersRouter.post(
  "/generate",
  requireRole("SUPER_ADMIN", "ADMIN", "CASHIER"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req) ?? req.body.tenantId;
    if (!tenantId) throw ApiError.badRequest("tenantId is required");
    const body = generateSchema.parse(req.body);

    const pkg = await prisma.package.findFirst({ where: { id: body.packageId, tenantId } });
    if (!pkg) throw ApiError.notFound("Package not found for this tenant");

    const batchId = randomUUID();
    const expiresAt = body.validDays ? dayjs().add(body.validDays, "day").toDate() : null;

    const codes = new Set<string>();
    while (codes.size < body.quantity) codes.add(generateCode(body.codeLength));

    const vouchers = await prisma.$transaction(
      Array.from(codes).map((code) =>
        prisma.voucher.create({
          data: { tenantId, packageId: pkg.id, code, batchId, expiresAt },
        })
      )
    );

    await recordAudit(req, {
      action: "voucher.generate_batch",
      entityType: "VoucherBatch",
      entityId: batchId,
      metadata: { quantity: body.quantity, packageId: pkg.id },
    });

    res.status(201).json({ data: { batchId, count: vouchers.length, vouchers } });
  })
);

vouchersRouter.get(
  "/",
  requireRole("SUPER_ADMIN", "ADMIN", "CASHIER"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const { status, batchId, page = "1", pageSize = "50" } = req.query as Record<string, string>;
    const take = Math.min(parseInt(pageSize, 10) || 50, 200);
    const skip = (parseInt(page, 10) - 1) * take;

    const where = {
      ...(tenantId ? { tenantId } : {}),
      ...(status ? { status: status as never } : {}),
      ...(batchId ? { batchId } : {}),
    };

    const [vouchers, total] = await Promise.all([
      prisma.voucher.findMany({ where, include: { package: true }, skip, take, orderBy: { createdAt: "desc" } }),
      prisma.voucher.count({ where }),
    ]);
    res.json({ data: vouchers, meta: { total, page: Number(page), pageSize: take } });
  })
);

/**
 * Redeem a voucher code — used by the captive portal login flow.
 * This is intentionally unauthenticated (public) since guests redeeming a
 * scratch card have not logged in yet; abuse is mitigated by rate limiting
 * and one-time-use codes.
 */
vouchersRouter.post(
  "/redeem",
  asyncHandler(async (req, res) => {
    const { code, macAddress, phone } = z
      .object({ code: z.string().min(4), macAddress: z.string().optional(), phone: z.string().optional() })
      .parse(req.body);

    const voucher = await prisma.voucher.findUnique({ where: { code: code.toUpperCase() }, include: { package: true } });
    if (!voucher) throw ApiError.notFound("Invalid voucher code");
    if (voucher.status !== "UNUSED") throw ApiError.conflict("Voucher has already been used or expired");
    if (voucher.expiresAt && voucher.expiresAt < new Date()) {
      await prisma.voucher.update({ where: { id: voucher.id }, data: { status: "EXPIRED" } });
      throw ApiError.conflict("Voucher has expired");
    }

    let customer = phone
      ? await prisma.customer.findFirst({ where: { tenantId: voucher.tenantId, phone } })
      : null;
    if (!customer) {
      customer = await prisma.customer.create({
        data: {
          tenantId: voucher.tenantId,
          fullName: phone ?? `Guest-${voucher.code}`,
          phone: phone ?? "unknown",
          status: "ACTIVE",
        },
      });
    }

    const expiresAt = voucher.package.validityMinutes
      ? dayjs().add(voucher.package.validityMinutes, "minute").toDate()
      : dayjs().add(30, "day").toDate();

    const [, subscription] = await prisma.$transaction([
      prisma.voucher.update({
        where: { id: voucher.id },
        data: { status: "USED", usedAt: new Date(), usedByPhone: phone },
      }),
      prisma.subscription.create({
        data: { customerId: customer.id, packageId: voucher.packageId, expiresAt },
      }),
    ]);

    if (macAddress) {
      await prisma.device
        .create({ data: { customerId: customer.id, macAddress: macAddress.toUpperCase(), isPrimary: true } })
        .catch(() => undefined); // ignore duplicate device binding
    }

    res.json({ data: { customerId: customer.id, subscription } });
  })
);
