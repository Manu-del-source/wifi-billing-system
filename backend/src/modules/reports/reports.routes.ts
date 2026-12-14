import { Router } from "express";
import dayjs from "dayjs";
import { prisma } from "../../config/prisma";
import { asyncHandler } from "../../utils/apiError";
import { requireAuth, requireRole, scopeToTenant } from "../../middleware/auth";

export const reportsRouter = Router();
reportsRouter.use(requireAuth, requireRole("SUPER_ADMIN", "ADMIN", "CASHIER"));

function rangeFromQuery(range?: string) {
  const to = dayjs();
  switch (range) {
    case "7d":
      return { from: to.subtract(7, "day").toDate(), to: to.toDate() };
    case "30d":
      return { from: to.subtract(30, "day").toDate(), to: to.toDate() };
    case "365d":
      return { from: to.subtract(365, "day").toDate(), to: to.toDate() };
    default:
      return { from: to.subtract(30, "day").toDate(), to: to.toDate() };
  }
}

/** Revenue + sales count grouped by day, for the dashboard's main chart. */
reportsRouter.get(
  "/sales",
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const { from, to } = rangeFromQuery(req.query.range as string);

    const payments = await prisma.payment.findMany({
      where: { ...(tenantId ? { tenantId } : {}), status: "COMPLETED", createdAt: { gte: from, lte: to } },
      select: { amount: true, createdAt: true, method: true },
    });

    const byDay = new Map<string, { revenue: number; count: number }>();
    for (const p of payments) {
      const key = dayjs(p.createdAt).format("YYYY-MM-DD");
      const entry = byDay.get(key) ?? { revenue: 0, count: 0 };
      entry.revenue += Number(p.amount);
      entry.count += 1;
      byDay.set(key, entry);
    }

    const series = Array.from(byDay.entries())
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([date, v]) => ({ date, ...v }));

    res.json({
      data: {
        series,
        totalRevenue: payments.reduce((sum: number, p: { amount: unknown }) => sum + Number(p.amount), 0),
        totalTransactions: payments.length,
      },
    });
  })
);

/** Which packages sell the most — powers the "package popularity" widget. */
reportsRouter.get(
  "/package-popularity",
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const { from, to } = rangeFromQuery(req.query.range as string);

    const subscriptions = await prisma.subscription.findMany({
      where: { createdAt: { gte: from, lte: to }, package: tenantId ? { tenantId } : undefined },
      include: { package: true },
    });

    const byPackage = new Map<string, { name: string; count: number; revenue: number }>();
    for (const s of subscriptions) {
      const entry = byPackage.get(s.packageId) ?? { name: s.package.name, count: 0, revenue: 0 };
      entry.count += 1;
      entry.revenue += Number(s.package.price);
      byPackage.set(s.packageId, entry);
    }

    res.json({ data: Array.from(byPackage.values()).sort((a, b) => b.count - a.count) });
  })
);

/** Currently-online customer count and recent session activity. */
reportsRouter.get(
  "/active-users",
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const activeSessions = await prisma.session.count({
      where: { status: "ACTIVE", ...(tenantId ? { router: { tenantId } } : {}) },
    });
    const activeSubscriptions = await prisma.subscription.count({
      where: { isActive: true, expiresAt: { gt: new Date() }, customer: tenantId ? { tenantId } : undefined },
    });
    const access = {enabledOnRouter: true, syncError: null, expiresAt: {gt: new Date()}, suspended: false,
      customer: {status: "ACTIVE" as const, ...(tenantId ? {tenantId} : {})}};
    const [pppoe,hotspot] = await Promise.all([
      prisma.accessAccount.count({where: {...access, mode: "PPPOE"}}),
      prisma.accessAccount.count({where: {...access, mode: "HOTSPOT"}}),
    ]);
    res.json({ data: { activeSessions, activeSubscriptions, pppoe, hotspot } });
  })
);

/** Technician performance — maintenance tickets resolved per technician. */
reportsRouter.get(
  "/technician-performance",
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const { from, to } = rangeFromQuery(req.query.range as string);

    const logs = await prisma.routerMaintenanceLog.findMany({
      where: { createdAt: { gte: from, lte: to }, router: tenantId ? { tenantId } : undefined },
      include: { technician: { select: { id: true, fullName: true } } },
    });

    const byTech = new Map<string, { name: string; total: number; resolved: number }>();
    for (const log of logs) {
      const entry = byTech.get(log.technicianId) ?? { name: log.technician.fullName, total: 0, resolved: 0 };
      entry.total += 1;
      if (log.resolvedAt) entry.resolved += 1;
      byTech.set(log.technicianId, entry);
    }

    res.json({ data: Array.from(byTech.values()) });
  })
);

/** CSV export for any of the above — pass ?type=sales|payments|customers */
reportsRouter.get(
  "/export",
  asyncHandler(async (req, res) => {
    const tenantId = scopeToTenant(req);
    const type = (req.query.type as string) ?? "payments";

    let rows: Record<string, unknown>[] = [];
    if (type === "customers") {
      const customers = await prisma.customer.findMany({ where: tenantId ? { tenantId } : {} });
      rows = customers.map((c: (typeof customers)[number]) => ({
        id: c.id, fullName: c.fullName, phone: c.phone, email: c.email ?? "",
        status: c.status, createdAt: c.createdAt.toISOString(),
      }));
    } else {
      const payments = await prisma.payment.findMany({ where: tenantId ? { tenantId } : {}, include: { customer: true } });
      rows = payments.map((p: (typeof payments)[number]) => ({
        id: p.id, customer: p.customer?.fullName ?? "", amount: p.amount.toString(),
        method: p.method, status: p.status, createdAt: p.createdAt.toISOString(),
      }));
    }

    const header = rows.length ? Object.keys(rows[0]).join(",") : "";
    const csvRows = rows.map((r) => Object.values(r).map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","));
    const csv = [header, ...csvRows].join("\n");

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="${type}-report.csv"`);
    res.send(csv);
  })
);
