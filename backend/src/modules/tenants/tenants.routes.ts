import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { asyncHandler, ApiError } from "../../utils/apiError";
import { requireAuth, requireRole } from "../../middleware/auth";
import { recordAudit } from "../../middleware/auditLog";

export const tenantsRouter = Router();
tenantsRouter.use(requireAuth, requireRole("SUPER_ADMIN"));

const tenantSchema = z.object({
  name: z.string().min(2),
  slug: z
    .string()
    .min(2)
    .regex(/^[a-z0-9-]+$/, "slug must be lowercase letters, numbers, and hyphens"),
  contactEmail: z.string().email(),
  contactPhone: z.string().min(9),
  address: z.string().optional(),
});

/**
 * @openapi
 * /api/tenants:
 *   get:
 *     summary: List all ISP tenants on the platform (Super Admin only)
 *     tags: [Tenants]
 */
tenantsRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const tenants = await prisma.tenant.findMany({
      include: { _count: { select: { customers: true, users: true, routers: true } } },
      orderBy: { createdAt: "desc" },
    });
    res.json({ data: tenants });
  })
);

tenantsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = tenantSchema.parse(req.body);
    const existing = await prisma.tenant.findUnique({ where: { slug: body.slug } });
    if (existing) throw ApiError.conflict("A tenant with this slug already exists");

    const tenant = await prisma.tenant.create({ data: { ...body, status: "TRIAL" } });
    await prisma.tenantSetting.create({ data: { tenantId: tenant.id } });

    await recordAudit(req, { action: "tenant.create", entityType: "Tenant", entityId: tenant.id });
    res.status(201).json({ data: tenant });
  })
);

tenantsRouter.patch(
  "/:id/status",
  asyncHandler(async (req, res) => {
    const { status } = z
      .object({ status: z.enum(["ACTIVE", "SUSPENDED", "TRIAL", "CANCELLED"]) })
      .parse(req.body);
    const tenant = await prisma.tenant.update({ where: { id: req.params.id }, data: { status } });
    await recordAudit(req, { action: "tenant.status_change", entityType: "Tenant", entityId: tenant.id });
    res.json({ data: tenant });
  })
);
