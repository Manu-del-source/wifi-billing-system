import { RouterOSAPI } from "node-routeros";
import { decryptSecret } from "@/utils/crypto";
import { logger } from "@/utils/logger";

interface RouterConnectionInfo {
  host: string;
  apiPort: number;
  apiUsername: string;
  apiPasswordEnc: string;
  useTls: boolean;
}

/**
 * Opens a short-lived RouterOS API connection, runs the callback, then
 * always closes it. MikroTik's API connections are cheap to open but must
 * be explicitly closed or the router accumulates stale sessions.
 */
async function withConnection<T>(info: RouterConnectionInfo, fn: (api: RouterOSAPI) => Promise<T>): Promise<T> {
  const api = new RouterOSAPI({
    host: info.host,
    user: info.apiUsername,
    password: decryptSecret(info.apiPasswordEnc),
    port: info.apiPort,
    tls: info.useTls ? {} : undefined,
    timeout: 8,
  });

  await api.connect();
  try {
    return await fn(api);
  } finally {
    api.close();
  }
}

/** Verifies credentials/reachability — used by the "Test Connection" button in Settings. */
export async function testConnection(info: RouterConnectionInfo): Promise<{ ok: boolean; identity?: string; error?: string }> {
  try {
    const identity = await withConnection(info, async (api) => {
      const rows = await api.write("/system/identity/print");
      return rows[0]?.name as string | undefined;
    });
    return { ok: true, identity };
  } catch (err) {
    logger.warn("MikroTik connection test failed", { host: info.host, error: (err as Error).message });
    return { ok: false, error: (err as Error).message };
  }
}

/** Lists currently active hotspot sessions on the router (for live "online users"). */
export async function getActiveHotspotUsers(info: RouterConnectionInfo) {
  return withConnection(info, (api) => api.write("/ip/hotspot/active/print"));
}

/** Lists active PPPoE sessions. */
export async function getActivePppoeSessions(info: RouterConnectionInfo) {
  return withConnection(info, (api) => api.write("/ppp/active/print"));
}

/**
 * Provisions (or updates) a hotspot user on the router immediately after a
 * package purchase — this is what actually lets the customer get online.
 */
export async function createHotspotUser(
  info: RouterConnectionInfo,
  params: { username: string; password: string; profile: string; macAddress?: string; limitBytesTotal?: number }
) {
  return withConnection(info, (api) =>
    api.write("/ip/hotspot/user/add", [
      `=name=${params.username}`,
      `=password=${params.password}`,
      `=profile=${params.profile}`,
      ...(params.macAddress ? [`=mac-address=${params.macAddress}`] : []),
      ...(params.limitBytesTotal ? [`=limit-bytes-total=${params.limitBytesTotal}`] : []),
    ])
  );
}

/** Provisions a PPPoE secret for wired/fixed subscribers. */
export async function createPppoeSecret(
  info: RouterConnectionInfo,
  params: { username: string; password: string; profile: string }
) {
  return withConnection(info, (api) =>
    api.write("/ppp/secret/add", [
      `=name=${params.username}`,
      `=password=${params.password}`,
      `=service=pppoe`,
      `=profile=${params.profile}`,
    ])
  );
}

/** Disconnects an active session (used for expiry enforcement or manual kick). */
export async function disconnectSession(info: RouterConnectionInfo, sessionId: string, type: "hotspot" | "pppoe") {
  const path = type === "hotspot" ? "/ip/hotspot/active/remove" : "/ppp/active/remove";
  return withConnection(info, (api) => api.write(path, [`=.id=${sessionId}`]));
}

/**
 * Creates/updates a queue that enforces the package's download/upload speed
 * limits (and optional burst) for a given target IP or hotspot user.
 */
export async function applyBandwidthLimit(
  info: RouterConnectionInfo,
  params: { target: string; downloadKbps: number; uploadKbps: number; burstDownloadKbps?: number; burstUploadKbps?: number }
) {
  const maxLimit = `${params.uploadKbps}k/${params.downloadKbps}k`;
  const burstLimit =
    params.burstUploadKbps && params.burstDownloadKbps
      ? `${params.burstUploadKbps}k/${params.burstDownloadKbps}k`
      : undefined;

  return withConnection(info, (api) =>
    api.write("/queue/simple/add", [
      `=name=queue-${params.target}`,
      `=target=${params.target}`,
      `=max-limit=${maxLimit}`,
      ...(burstLimit ? [`=burst-limit=${burstLimit}`] : []),
    ])
  );
}
