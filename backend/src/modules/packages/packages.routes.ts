import { Router } from "express";
import { z } from "zod";
import { PackageAuthMode, PackageType } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { asyncHandler, ApiError } from "../../utils/apiError";
import { requireAuth, requireRole, scopeToTenant } from "../../middleware/auth";
import { recordAudit } from "../../middleware/auditLog";

export const packagesRouter = Router();
packagesRouter.use(requireAuth);

const packageSchema = z.object({
  name: z.string().min(2),
  description: z.string().optional(),
  type: z.nativeEnum(PackageType),
  authMode: z.nativeEnum(PackageAuthMode).default("HOTSPOT"),
  price: z.number().nonnegative(),
  validityMinutes: z.number().int().positive().optional(),
  dataCapMb: z.number().int().positive().optional(),
  isUnlimited: z.boolean().default(false),
  downloadSpeedKbps: z.number().int().positive().optional(),
  uploadSpeedKbps: z.number().int().positive().optional(),
  burstDownloadKbps: z.number().int().positive().optional(),
  burstUploadKbps: z.number().int().positive().optional(),
  fupThresholdMb: z.number().int().positive().optional(),
  fupThrottleKbps: z.number().int().positive().optional(),
  deviceLimit: z.number().int().positive().default(1),
  sortOrder: z.number().int().default(0),
});

packagesRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const { active } = req.query as Record<string, string>;
    const packages = await prisma.package.findMany({
      where: {
        ...(tenantId ? { tenantId } : {}),
        ...(active !== undefined ? { isActive: active === "true" } : {}),
      },
      orderBy: [{ sortOrder: "asc" }, { price: "asc" }],
    });
    res.json({ data: packages });
  })
);

packagesRouter.post(
  "/",
  requireRole("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req) ?? req.body.tenantId;
    if (!tenantId) throw ApiError.badRequest("tenantId is required");
    const body = packageSchema.parse(req.body);

    const pkg = await prisma.package.create({ data: { ...body, tenantId } });
    await recordAudit(req, { action: "package.create", entityType: "Package", entityId: pkg.id });
    res.status(201).json({ data: pkg });
  })
);

packagesRouter.patch(
  "/:id",
  requireRole("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const existing = await prisma.package.findFirst({
      where: { id: req.params.id, ...(tenantId ? { tenantId } : {}) },
    });
    if (!existing) throw ApiError.notFound("Package not found");

    const body = packageSchema.partial().parse(req.body);
    if (Object.keys(body).some(key => !["name", "description", "sortOrder"].includes(key)) &&
      (await prisma.accessAccount.count({where: {packageId: existing.id}}) || await prisma.payment.count({where: {accessPackageId: existing.id}}))) {
      throw ApiError.conflict("This package has subscriber accounts. Create a new package instead of changing existing billing terms.");
    }
    const pkg = await prisma.package.update({ where: { id: existing.id }, data: body });
    await recordAudit(req, { action: "package.update", entityType: "Package", entityId: pkg.id });
    res.json({ data: pkg });
  })
);

packagesRouter.delete(
  "/:id",
  requireRole("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const existing = await prisma.package.findFirst({
      where: { id: req.params.id, ...(tenantId ? { tenantId } : {}) },
    });
    if (!existing) throw ApiError.notFound("Package not found");

    // Soft-delete: deactivate rather than remove, to preserve history on
    // past subscriptions/vouchers that reference this package.
    await prisma.package.update({ where: { id: existing.id }, data: { isActive: false } });
    await recordAudit(req, { action: "package.deactivate", entityType: "Package", entityId: existing.id });
    res.json({ success: true });
  })
);
