import { Router } from "express";
import { prisma } from "../../config/prisma";
import { asyncHandler } from "../../utils/apiError";
import { requireAuth, requireRole, scopeToTenant } from "../../middleware/auth";

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get(
  "/",
  requireRole("SUPER_ADMIN", "ADMIN", "CASHIER"),
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const { channel, status, page = "1", pageSize = "30" } = req.query as Record<string, string>;
    const take = Math.min(parseInt(pageSize, 10) || 30, 100);
    const skip = (parseInt(page, 10) - 1) * take;

    const where = {
      ...(tenantId ? { tenantId } : {}),
      ...(channel ? { channel: channel as never } : {}),
      ...(status ? { status: status as never } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.notification.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
      prisma.notification.count({ where }),
    ]);
    res.json({ data: items, meta: { total, page: Number(page), pageSize: take } });
  })
);
