import { Router } from "express";
import { z } from "zod";
import { CustomerStatus, IdentityDocType } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { asyncHandler, ApiError } from "../../utils/apiError";
import { requireAuth, requireRole, scopeToTenant } from "../../middleware/auth";
import { recordAudit } from "../../middleware/auditLog";

export const customersRouter = Router();
customersRouter.use(requireAuth);

const createCustomerSchema = z.object({
  fullName: z.string().min(2),
  phone: z.string().min(9),
  email: z.string().email().optional(),
  identityDocType: z.nativeEnum(IdentityDocType).optional(),
  identityDocNo: z.string().optional(),
  address: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  branchId: z.string().uuid().optional(),
});

/**
 * @openapi
 * /api/customers:
 *   get:
 *     summary: List customers with search and filters (tenant-scoped)
 *     tags: [Customers]
 */
customersRouter.get(
  "/",
  requireRole("SUPER_ADMIN", "ADMIN", "CASHIER", "TECHNICIAN"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const { q, status, branchId, page = "1", pageSize = "20" } = req.query as Record<string, string>;

    const where = {
      ...(tenantId ? { tenantId } : {}),
      ...(status ? { status: status as CustomerStatus } : {}),
      ...(branchId ? { branchId } : {}),
      ...(q
        ? {
            OR: [
              { fullName: { contains: q, mode: "insensitive" as const } },
              { phone: { contains: q } },
              { email: { contains: q, mode: "insensitive" as const } },
              { identityDocNo: { contains: q } },
            ],
          }
        : {}),
    };

    const take = Math.min(parseInt(pageSize, 10) || 20, 100);
    const skip = (parseInt(page, 10) - 1) * take;

    const [customers, total] = await Promise.all([
      prisma.customer.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: "desc" },
        include: { subscriptions: { where: { isActive: true }, include: { package: true } } },
      }),
      prisma.customer.count({ where }),
    ]);

    res.json({ data: customers, meta: { total, page: Number(page), pageSize: take } });
  })
);

customersRouter.get(
  "/:id",
  requireRole("SUPER_ADMIN", "ADMIN", "CASHIER", "TECHNICIAN"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const customer = await prisma.customer.findFirst({
      where: { id: req.params.id, ...(tenantId ? { tenantId } : {}) },
      include: {
        notes: { orderBy: { createdAt: "desc" } },
        kycDocuments: true,
        devices: true,
        subscriptions: { include: { package: true }, orderBy: { createdAt: "desc" } },
        payments: { orderBy: { createdAt: "desc" }, take: 20 },
      },
    });
    if (!customer) throw ApiError.notFound("Customer not found");
    res.json({ data: customer });
  })
);

customersRouter.post(
  "/",
  requireRole("SUPER_ADMIN", "ADMIN", "CASHIER"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req) ?? req.body.tenantId;
    if (!tenantId) throw ApiError.badRequest("tenantId is required");
    const body = createCustomerSchema.parse(req.body);

    const customer = await prisma.customer.create({
      data: { ...body, tenantId, status: "PENDING_KYC" },
    });

    await recordAudit(req, { action: "customer.create", entityType: "Customer", entityId: customer.id });
    res.status(201).json({ data: customer });
  })
);

customersRouter.patch(
  "/:id",
  requireRole("SUPER_ADMIN", "ADMIN", "CASHIER"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const existing = await prisma.customer.findFirst({
      where: { id: req.params.id, ...(tenantId ? { tenantId } : {}) },
    });
    if (!existing) throw ApiError.notFound("Customer not found");

    const body = createCustomerSchema.partial().parse(req.body);
    const customer = await prisma.customer.update({ where: { id: existing.id }, data: body });

    await recordAudit(req, { action: "customer.update", entityType: "Customer", entityId: customer.id });
    res.json({ data: customer });
  })
);

customersRouter.post(
  "/:id/status",
  requireRole("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const { status } = z.object({ status: z.nativeEnum(CustomerStatus) }).parse(req.body);
    const tenantId = scopeToTenant(req);
    const existing = await prisma.customer.findFirst({
      where: { id: req.params.id, ...(tenantId ? { tenantId } : {}) },
    });
    if (!existing) throw ApiError.notFound("Customer not found");

    const customer = await prisma.$transaction(async tx => {
      const updated = await tx.customer.update({where: {id: existing.id}, data: {status}});
      await tx.accessAccount.updateMany({where: {customerId: existing.id}, data: {nextSyncAt: new Date()}});
      return updated;
    });
    await recordAudit(req, {
      action: "customer.status_change",
      entityType: "Customer",
      entityId: customer.id,
      metadata: { from: existing.status, to: status },
    });
    res.json({ data: customer });
  })
);

customersRouter.post(
  "/:id/notes",
  requireRole("SUPER_ADMIN", "ADMIN", "CASHIER", "TECHNICIAN"),
  asyncHandler(async (req, res) => {
    const { note } = z.object({ note: z.string().min(1) }).parse(req.body);
    const tenantId = scopeToTenant(req);
    if (!await prisma.customer.findFirst({where: {id: req.params.id, ...(tenantId ? {tenantId} : {})}})) throw ApiError.notFound("Customer not found");
    const created = await prisma.customerNote.create({
      data: { customerId: req.params.id, authorId: req.auth!.userId, note },
    });
    res.status(201).json({ data: created });
  })
);

customersRouter.post(
  "/:id/devices",
  requireRole("SUPER_ADMIN", "ADMIN", "TECHNICIAN"),
  asyncHandler(async (req, res) => {
    const { macAddress, label } = z
      .object({ macAddress: z.string().min(12), label: z.string().optional() })
      .parse(req.body);

    const tenantId = scopeToTenant(req);
    const customer = await prisma.customer.findFirst({
      where: { id: req.params.id, ...(tenantId ? {tenantId} : {}) },
      include: { devices: true, subscriptions: { where: { isActive: true }, include: { package: true } } },
    });
    if (!customer) throw ApiError.notFound("Customer not found");

    const deviceLimit = customer.subscriptions[0]?.package.deviceLimit ?? 1;
    if (customer.devices.length >= deviceLimit) {
      throw ApiError.conflict(`Device limit of ${deviceLimit} reached for this account`);
    }

    const device = await prisma.device.create({
      data: { customerId: customer.id, macAddress: macAddress.toUpperCase(), label },
    });
    res.status(201).json({ data: device });
  })
);
