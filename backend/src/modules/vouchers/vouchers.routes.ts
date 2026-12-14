import { Router } from "express";
import { z } from "zod";
import dayjs from "dayjs";
import { randomUUID } from "crypto";
import { prisma } from "../../config/prisma";
import { asyncHandler, ApiError } from "../../utils/apiError";
import { requireAuth, requireRole, scopeToTenant } from "../../middleware/auth";
import { recordAudit } from "../../middleware/auditLog";
import { validatePlan } from "../access/access.policy";
import { generateCode } from "../../utils/crypto";

export const vouchersRouter = Router();
vouchersRouter.use(requireAuth);

const generateSchema = z.object({
  packageId: z.string().min(1),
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
    validatePlan(pkg, "HOTSPOT");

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

// Public redemptions are handled by /api/hotspot/:routerId/redeem, which
// atomically claims a tenant-scoped voucher and creates a network account.
