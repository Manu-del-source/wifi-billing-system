import type { AccessMode, Package } from "@prisma/client";
import { ApiError } from "../../utils/apiError";

export function validatePlan(pkg: Package, mode: AccessMode) {
  if (!pkg.isActive || (pkg.authMode !== "BOTH" && pkg.authMode !== mode))
    throw ApiError.badRequest("Select an active package compatible with this connection type");
  if (!pkg.validityMinutes || !pkg.downloadSpeedKbps || !pkg.uploadSpeedKbps)
    throw ApiError.badRequest("Network packages require validity and both speed limits");
  // Fail closed rather than advertise a quota/FUP/burst that is not enforced.
  if (pkg.dataCapMb || pkg.fupThresholdMb || pkg.fupThrottleKbps || pkg.burstDownloadKbps ||
      pkg.burstUploadKbps || ["DATA_BASED", "NIGHT_BUNDLE"].includes(pkg.type))
    throw ApiError.badRequest("Only fixed-duration, speed-limited plans are supported by automatic provisioning");
  if (mode === "PPPOE" && pkg.deviceLimit !== 1)
    throw ApiError.badRequest("PPPoE supports one simultaneous router connection per account");
}

export function extendExpiry(current: Date | null, minutes: number, now: Date) {
  return new Date(Math.max(now.getTime(), current?.getTime() ?? 0) + minutes * 60_000);
}

export function shouldEnable(account: { suspended: boolean; expiresAt: Date | null; customer: {status: string}; router: {tenant: {status: string}} }, now: Date) {
  return !account.suspended && account.customer.status === "ACTIVE" &&
    ["ACTIVE", "TRIAL"].includes(account.router.tenant.status) &&
    !!account.expiresAt && account.expiresAt > now;
}

/** Self-service can buy a different duration at the same contracted speed.
 * A bandwidth change requires a separate commercial/admin workflow. */
export function validateRenewalPlan(current: Package, selected: Package) {
  validatePlan(selected, "PPPOE");
  if (selected.tenantId !== current.tenantId || selected.downloadSpeedKbps !== current.downloadSpeedKbps ||
      selected.uploadSpeedKbps !== current.uploadSpeedKbps || selected.deviceLimit !== current.deviceLimit ||
      !selected.price.gt(0)) throw ApiError.badRequest("Choose a renewal package for your current connection speed");
}

export function shouldRestrictForRenewal(account: {mode: AccessMode; suspended:boolean; expiresAt:Date|null;
  customer:{status:string}; router:{tenant:{status:string}}}, now:Date) {
  return account.mode === "PPPOE" && !account.suspended && account.customer.status === "ACTIVE" &&
    ["ACTIVE","TRIAL"].includes(account.router.tenant.status) &&
    !!account.expiresAt && account.expiresAt <= now;
}
