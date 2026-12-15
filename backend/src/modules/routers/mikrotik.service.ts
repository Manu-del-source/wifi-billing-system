import { RouterOSAPI } from "node-routeros";
import { decryptSecret } from "../../utils/crypto";
import { simulator, simulatedHost, isSimulatedRouter } from "./router.simulator";
export { isSimulatedRouter } from "./router.simulator";
import { connectionDiagnostic, type ConnectionIssue } from "./connection-diagnostics";
import { logger } from "../../utils/logger";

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
async function withConnection<T>(info: RouterConnectionInfo, fn: (api: RouterWrite) => Promise<T>): Promise<T> {
  if (process.env.ROUTER_SIMULATOR === "true") {
    if (!isSimulatedRouter(info.host)) throw new Error("Lab can only use the simulated router");
    return fn(simulator);
  }
  if (info.host === simulatedHost) throw new Error("Simulator disabled");
  // The service must not be usable as a generic network probe.
  const hosts = (process.env.ROUTER_ALLOWED_HOSTS ?? "").split(",").map(h => h.trim()).filter(Boolean);
  if ((process.env.NODE_ENV === "production" || hosts.length) && !hosts.includes(info.host)) {
    throw new Error("Router is not in the configured allowlist");
  }
  if (process.env.NODE_ENV === "production" && !info.useTls && process.env.ROUTER_PRIVATE_TUNNEL !== "true") {
    throw new Error("Router API requires TLS or a private encrypted management tunnel");
  }
  const api = new RouterOSAPI({
    host: info.host,
    user: info.apiUsername,
    password: decryptSecret(info.apiPasswordEnc),
    port: info.apiPort,
    tls: info.useTls ? {rejectUnauthorized: true} : undefined,
    timeout: 8,
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const networkFailure = new Promise<never>((_, reject) => {
      api.once("error", (error) => reject(error instanceof Error ? error : new Error("Router connection interrupted")));
      api.once("close", () => reject(new Error("Router connection closed")));
      timer = setTimeout(() => reject(new Error("Router operation timed out")), 30_000);
    });
    return await Promise.race([networkFailure, (async () => { await api.connect(); return fn({write:(command,args)=>api.write(command,...(args ? [args] : []))}); })()]);
  } finally {
    if (timer) clearTimeout(timer);
    if (api.connected) await api.close();
  }
}

/** Verifies credentials/reachability — used by the "Test Connection" button in Settings. */
export async function testConnection(info: RouterConnectionInfo): Promise<{ ok: boolean; identity?: string; error?: string; code?:ConnectionIssue; simulated?:boolean }> {
  try {
    const identity = await withConnection(info, async (api) => {
      const rows = await api.write("/system/identity/print");
      return rows[0]?.name as string | undefined;
    });
    if (!identity) throw new Error("Router did not return its identity");
    return { ok: true, identity, simulated:isSimulatedRouter(info.host) };
  } catch (err) {
    const issue=connectionDiagnostic(err);
    logger.warn("MikroTik connection test failed", { host: info.host, code:issue.code });
    return { ok: false, code:issue.code, error:issue.message };
  }
}

/** Lists currently active hotspot sessions on the router (for live "online users"). */
export async function getActiveHotspotUsers(info: RouterConnectionInfo) {
  return withConnection(info, (api) => api.write("/ip/hotspot/active/print"));
}

/** Lists active PPPoE sessions. */
export async function getActivePppoeSessions(info: RouterConnectionInfo) {
  return withConnection(info, (api) => api.write("/ppp/active/print", ["?service=pppoe"]));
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

type ManagedRouter = RouterConnectionInfo & {
  pppLocalAddress: string | null; pppRemotePool: string | null; hotspotServer: string | null;
};
type AccessConfiguration = {
  id: string; username: string; password: string; mode: "HOTSPOT" | "PPPOE";
  enabled: boolean; renewalOnly?:boolean; downloadKbps: number; uploadKbps: number; deviceLimit: number; remainingSeconds: number;
};
type RouterWrite = { write(command: string, args?: string[]): ReturnType<RouterOSAPI["write"]> };

/** Only manage records tagged with our immutable account ID. Never overwrite
 * an unrelated local user or profile, even if its name collides. */
export async function applyAccess(api: RouterWrite, info: ManagedRouter, params: AccessConfiguration) {
  const hotspot = params.mode === "HOTSPOT";
  const userPath = hotspot ? "/ip/hotspot/user" : "/ppp/secret";
  const profilePath = hotspot ? "/ip/hotspot/user/profile" : "/ppp/profile";
  const activePath = hotspot ? "/ip/hotspot/active" : "/ppp/active";
  const profile = `sn-${params.id}`;
  const owner = `sokoni-net:${params.id}`;
  const find = async (path: string, name: string) => {
    const rows = await api.write(`${path}/print`, [`?name=${name}`]);
    if (rows.length > 1 || rows.some(row => row.comment !== owner)) throw new Error("Unmanaged RouterOS record collision");
    return rows[0];
  };
  const upsert = async (path: string, name: string, fields: string[]) => {
    const row = await find(path, name);
    await api.write(`${path}/${row ? "set" : "add"}`, [
      ...(row ? [`=.id=${row[".id"]}`] : [`=name=${name}`, `=comment=${owner}`]), ...fields,
    ]);
  };
  const user = await find(userPath, params.username);
  const disconnect = async () => {
    const rows = await api.write(`${activePath}/print`, [`?${hotspot ? "user" : "name"}=${params.username}`]);
    for (const row of rows) await api.write(`${activePath}/remove`, [`=.id=${row[".id"]}`]);
    if (hotspot) {
      const cookies = await api.write("/ip/hotspot/cookie/print", [`?user=${params.username}`]);
      for (const cookie of cookies) await api.write("/ip/hotspot/cookie/remove", [`=.id=${cookie[".id"]}`]);
    }
  };
  const renewalProfile = "sokoni-renewal";
  const disable = async () => {
    if (user) {
      await api.write(`${userPath}/set`, [`=.id=${user[".id"]}`, "=disabled=yes"]);
      await disconnect();
    }
  };
  if (!params.enabled) {
    if (hotspot || !params.renewalOnly) { await disable(); return; }

    // Revoke the old paid session before changing authentication profiles.
    if (user && user.profile !== renewalProfile) await disable();
    // This profile is deliberately operator-created: the app does not make
    // potentially unsafe changes to live firewall/NAT/DNS rule ordering.
    const profiles = await api.write("/ppp/profile/print", [`?name=${renewalProfile}`]);
    const restricted = profiles[0];
    const isNo = (value:unknown) => value === "no" || value === "false" || value === false;
    const isYes = (value:unknown) => value === "yes" || value === "true" || value === true;
    if (profiles.length !== 1 || restricted["interface-list"] !== renewalProfile ||
        !isNo(restricted["use-ipv6"]) || !isNo(restricted["use-mpls"]) || !isYes(restricted["only-one"]) ||
        !restricted["remote-address"] || restricted["remote-address"] === info.pppRemotePool ||
        !restricted["local-address"] || restricted.bridge ||
        (user && (user["remote-address"] || user["local-address"] || user["remote-ipv6-prefix"]))) {
      await disable();
      throw new Error("Restricted renewal profile is missing or unsafe");
    }
    await upsert(userPath, params.username, [`=password=${params.password}`, `=profile=${renewalProfile}`, "=service=pppoe", "=disabled=no"]);
    return;
  }
  // The CPE must reauthenticate with the paid profile after renewal.
  if (!hotspot && user?.profile === renewalProfile) await disable();
  if (params.downloadKbps <= 0 || params.uploadKbps <= 0) throw new Error("Invalid speed limits");
  if (hotspot ? !info.hotspotServer : (!info.pppLocalAddress || !info.pppRemotePool))
    throw new Error("Router access configuration is incomplete");

  await upsert(profilePath, profile, [
    `=rate-limit=${params.uploadKbps}k/${params.downloadKbps}k`,
    `=session-timeout=${params.remainingSeconds}s`,
    ...(hotspot ? [`=shared-users=${params.deviceLimit}`, "=add-mac-cookie=no"] :
      ["=only-one=yes", `=local-address=${info.pppLocalAddress}`, `=remote-address=${info.pppRemotePool}`]),
  ]);
  await upsert(userPath, params.username, [
    `=password=${params.password}`, `=profile=${profile}`, "=disabled=no",
    ...(hotspot ? [`=server=${info.hotspotServer}`] : ["=service=pppoe"]),
  ]);
}

export function provisionAccess(info: ManagedRouter, params: AccessConfiguration) {
  return withConnection(info, api => applyAccess(api, info, params));
}
