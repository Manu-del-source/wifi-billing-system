import { randomBytes, createHash } from "crypto";
import { Prisma, AccessMode } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { encryptSecret, decryptSecret } from "../../utils/crypto";
import { ApiError } from "../../utils/apiError";
import { validatePlan, extendExpiry, shouldEnable, shouldRestrictForRenewal } from "./access.policy";
import { provisionAccess, isSimulatedRouter } from "../routers/mikrotik.service";
import { logger } from "../../utils/logger";

export const accountInclude = { customer: { include: {tenant: true} }, router: {include: {tenant: true}}, package: true } as const;
export const tokenHash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function createAccount(tx: Prisma.TransactionClient, input: {
  tenantId: string; customerId: string; routerId: string; packageId: string; mode: AccessMode; portalToken?: string;
}) {
  const [customer, router, pkg] = await Promise.all([
    tx.customer.findFirst({where: {id: input.customerId, tenantId: input.tenantId}}),
    tx.router.findFirst({where: {id: input.routerId, tenantId: input.tenantId, vendor: "MIKROTIK"}}),
    tx.package.findFirst({where: {id: input.packageId, tenantId: input.tenantId}}),
  ]);
  if (!customer || !router || !pkg) throw ApiError.notFound("Customer, router or package was not found");
  validatePlan(pkg, input.mode);
  if (input.mode === "PPPOE" && (!router.pppLocalAddress || !router.pppRemotePool))
    throw ApiError.badRequest("Configure PPPoE local address and remote IP pool on the selected router");
  if (input.mode === "HOTSPOT" && (!router.hotspotServer || !router.hotspotLoginUrl))
    throw ApiError.badRequest("Configure the hotspot server name and HTTPS login URL on the selected router");
  return tx.accessAccount.create({data: {
    customerId: customer.id, routerId: router.id, packageId: pkg.id, mode: input.mode,
    username: `sn-${randomBytes(12).toString("hex")}`,
    passwordEnc: encryptSecret(randomBytes(18).toString("base64url")),
    portalTokenHash: input.portalToken ? tokenHash(input.portalToken) : undefined,
  }});
}

export async function lockAccount(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM access_accounts WHERE id = ${id} FOR UPDATE`;
  return tx.accessAccount.findUniqueOrThrow({where: {id}, include: accountInclude});
}

export async function creditAccess(tx: Prisma.TransactionClient, accountId: string, minutes: number, paymentId?: string, purchasedPackageId?: string | null) {
  const account = await lockAccount(tx, accountId);
  const now = new Date();
  const expiresAt = extendExpiry(account.expiresAt, minutes, now);
  await tx.subscription.updateMany({where: {accessAccountId: account.id, isActive: true}, data: {isActive: false}});
  await tx.subscription.create({data: {accessAccountId: account.id, customerId: account.customerId,
    packageId: purchasedPackageId ?? account.packageId, expiresAt, paymentId}});
  await tx.accessAccount.update({where: {id: account.id}, data: {expiresAt, nextSyncAt: now}});
}

// The database is the durable work queue. Lock one account while applying its
// desired state; successful remote operations can safely be replayed.
export async function reconcileOne(id: string) {
  await prisma.$transaction(async tx => {
    const a = await lockAccount(tx, id);
    const now = new Date();
    if (a.nextSyncAt > now) return;
    const enabled = shouldEnable(a, now);
    const approvedRouters = (process.env.PPPOE_RENEWAL_APPROVED_ROUTERS ?? "").split(",").map(v=>v.trim());
    const renewalOnly = shouldRestrictForRenewal(a,now) && a.router.pppRenewalEnabled &&
      (isSimulatedRouter(a.router.host) || approvedRouters.includes(a.router.id));
    try {
      await provisionAccess(a.router, {
        id: a.id, username: a.username, password: decryptSecret(a.passwordEnc), mode: a.mode,
        enabled, renewalOnly, downloadKbps: a.package.downloadSpeedKbps ?? 0, uploadKbps: a.package.uploadSpeedKbps ?? 0,
        deviceLimit: a.package.deviceLimit,
        remainingSeconds: Math.max(1, Math.floor(((a.expiresAt?.getTime() ?? 0) - now.getTime()) / 1000)),
      });
      const nextSyncAt = new Date(Math.min(now.getTime() + 300_000, enabled ? a.expiresAt!.getTime() : Infinity));
      await tx.accessAccount.update({where: {id}, data: {enabledOnRouter: enabled, renewalOnlyOnRouter: renewalOnly, lastSyncedAt: now, syncError: null, nextSyncAt}});
      if (a.expiresAt && a.expiresAt <= now) {
        await tx.subscription.updateMany({where: {accessAccountId: id, isActive: true}, data: {isActive: false}});
      }
    } catch {
      await tx.accessAccount.update({where: {id}, data: {syncError: "Router sync failed; retry scheduled", nextSyncAt: new Date(Date.now() + 30_000)}});
      logger.warn("Access reconciliation failed", {accountId: id});
    }
  }, {timeout: 90_000});
}

export async function reconcileDueAccounts() {
  const accounts = await prisma.accessAccount.findMany({where: {nextSyncAt: {lte: new Date()}}, select: {id: true}, orderBy: {nextSyncAt: "asc"}, take: 50});
  // Small batches avoid overwhelming an edge router.
  for (let i = 0; i < accounts.length; i += 4) {
    const results = await Promise.allSettled(accounts.slice(i, i + 4).map(a => reconcileOne(a.id)));
    if (results.some(result => result.status === "rejected")) logger.warn("One or more access sync transactions failed; will retry");
  }
}

export function publicAccount(a: Prisma.AccessAccountGetPayload<{include: typeof accountInclude}>) {
  return {id: a.id, simulated:isSimulatedRouter(a.router.host), username: a.username, mode: a.mode, customer: {id: a.customer.id, fullName: a.customer.fullName},
    router: {id: a.router.id, name: a.router.name}, package: {id: a.package.id, name: a.package.name, price: a.package.price},
    expiresAt: a.expiresAt, suspended: a.suspended, enabledOnRouter: a.enabledOnRouter,
    eligible: shouldEnable(a, new Date()), renewalOnlyOnRouter:a.renewalOnlyOnRouter, lastSyncedAt: a.lastSyncedAt, syncError: a.syncError};
}
