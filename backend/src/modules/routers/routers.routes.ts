import { Router } from "express";
import { z } from "zod";
import { RouterVendor } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { asyncHandler, ApiError } from "../../utils/apiError";
import { requireAuth, requireRole, scopeToTenant } from "../../middleware/auth";
import { recordAudit } from "../../middleware/auditLog";
import { encryptSecret } from "../../utils/crypto";
import * as mikrotik from "./mikrotik.service";

export const routersRouter = Router();
routersRouter.use(requireAuth);

const routerSchema = z.object({
  name: z.string().min(2),
  vendor: z.nativeEnum(RouterVendor).default("MIKROTIK"),
  host: z.string().min(3),
  apiPort: z.number().int().min(1).max(65535).default(8728),
  apiUsername: z.string().min(1),
  apiPassword: z.string().min(1),
  useTls: z.boolean().default(false),
  branchId: z.string().uuid().optional(),
  vlanId: z.number().int().optional(),
  pppLocalAddress: z.string().ip({version: "v4"}).optional(),
  pppRemotePool: z.string().min(1).max(64).optional(),
  pppRenewalEnabled:z.boolean().optional(),
  hotspotServer: z.string().min(1).max(64).optional(),
  hotspotLoginUrl: z.string().url().refine(value => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash;
  }, "Use the router's trusted HTTPS login URL").optional(),
});

routersRouter.get(
  "/",
  requireRole("SUPER_ADMIN", "ADMIN", "TECHNICIAN"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const routers = await prisma.router.findMany({
      where: tenantId ? { tenantId } : {},
      select: {
        id: true, name: true, vendor: true, host: true, apiPort: true, status: true,
        lastSeenAt: true, branchId: true, vlanId: true, createdAt: true, useTls: true, pppLocalAddress: true, pppRemotePool: true, pppRenewalEnabled: true, hotspotServer: true, hotspotLoginUrl: true,
        // apiPasswordEnc intentionally excluded from responses
      },
      orderBy: { createdAt: "desc" },
    });
    res.json({ data: routers });
  })
);

routersRouter.post(
  "/",
  requireRole("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req) ?? req.body.tenantId;
    if (!tenantId) throw ApiError.badRequest("tenantId is required");
    const body = routerSchema.parse(req.body);

    const router = await prisma.router.create({
      data: {
        tenantId,
        name: body.name,
        vendor: body.vendor,
        host: body.host,
        apiPort: body.apiPort,
        apiUsername: body.apiUsername,
        apiPasswordEnc: encryptSecret(body.apiPassword),
        useTls: body.useTls,
        branchId: body.branchId,
        vlanId: body.vlanId,
        pppLocalAddress: body.pppLocalAddress,
        pppRemotePool: body.pppRemotePool,
        pppRenewalEnabled:mikrotik.isSimulatedRouter(body.host) && !!body.pppRenewalEnabled,
        hotspotServer: body.hotspotServer,
        hotspotLoginUrl: body.hotspotLoginUrl,
      },
    });
    await recordAudit(req, { action: "router.create", entityType: "Router", entityId: router.id });
    res.status(201).json({ data: { ...router, apiPasswordEnc: undefined } });
  })
);

routersRouter.patch("/:id/access-settings", requireRole("SUPER_ADMIN", "ADMIN"), asyncHandler(async (req, res) => {
  const tenantId = scopeToTenant(req);
  const settings = routerSchema.pick({pppLocalAddress: true, pppRemotePool: true, pppRenewalEnabled: true, hotspotServer: true, hotspotLoginUrl: true}).parse(req.body);
  const router=await prisma.router.findFirst({where:{id:req.params.id,...(tenantId?{tenantId}:{})}});
  if (!router) throw ApiError.notFound("Router not found");
  if(settings.pppRenewalEnabled && !mikrotik.isSimulatedRouter(router.host) &&
    !(process.env.PPPOE_RENEWAL_APPROVED_ROUTERS??"").split(",").map(v=>v.trim()).includes(router.id))
      throw ApiError.badRequest("Complete the physical renewal firewall acceptance checks and approve this router in the backend configuration first");
  const result = await prisma.router.updateMany({where: {id: req.params.id, ...(tenantId ? {tenantId} : {})}, data: settings});
  if (!result.count) throw ApiError.notFound("Router not found");
  await prisma.accessAccount.updateMany({where: {routerId: req.params.id}, data: {nextSyncAt: new Date()}});
  res.json({success: true});
}));

routersRouter.post(
  "/:id/test-connection",
  requireRole("SUPER_ADMIN", "ADMIN", "TECHNICIAN"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const router = await prisma.router.findFirst({ where: { id: req.params.id, ...(tenantId ? { tenantId } : {}) } });
    if (!router) throw ApiError.notFound("Router not found");

    const result = await mikrotik.testConnection(router);
    await prisma.router.update({
      where: { id: router.id },
      data: { status: result.ok ? "ONLINE" : "OFFLINE", lastSeenAt: result.ok ? new Date() : router.lastSeenAt },
    });
    res.json({ data: result });
  })
);

routersRouter.get(
  "/:id/active-sessions",
  requireRole("SUPER_ADMIN", "ADMIN", "TECHNICIAN"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const router = await prisma.router.findFirst({ where: { id: req.params.id, ...(tenantId ? { tenantId } : {}) } });
    if (!router) throw ApiError.notFound("Router not found");

    const [hotspot, pppoe] = await Promise.all([
      mikrotik.getActiveHotspotUsers(router),
      mikrotik.getActivePppoeSessions(router),
    ]);
    res.json({ data: { hotspot, pppoe } });
  })
);

routersRouter.post(
  "/:id/disconnect-session/:sessionId",
  requireRole("SUPER_ADMIN", "ADMIN", "TECHNICIAN"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const router = await prisma.router.findFirst({ where: { id: req.params.id, ...(tenantId ? { tenantId } : {}) } });
    if (!router) throw ApiError.notFound("Router not found");

    const type = (req.query.type as string) === "pppoe" ? "pppoe" : "hotspot";
    await mikrotik.disconnectSession(router, req.params.sessionId, type);
    await recordAudit(req, { action: "router.disconnect_session", entityType: "Router", entityId: router.id });
    res.json({ success: true });
  })
);

routersRouter.post(
  "/:id/maintenance-log",
  requireRole("SUPER_ADMIN", "ADMIN", "TECHNICIAN"),
  asyncHandler(async (req, res) => {
    const { summary, resolvedAt } = z
      .object({ summary: z.string().min(1), resolvedAt: z.string().datetime().optional() })
      .parse(req.body);

    const tenantId = scopeToTenant(req);
    if (!await prisma.router.findFirst({where: {id: req.params.id, ...(tenantId ? {tenantId} : {})}})) throw ApiError.notFound("Router not found");
    const log = await prisma.routerMaintenanceLog.create({
      data: {
        routerId: req.params.id,
        technicianId: req.auth!.userId,
        summary,
        resolvedAt: resolvedAt ? new Date(resolvedAt) : undefined,
      },
    });
    res.status(201).json({ data: log });
  })
);
