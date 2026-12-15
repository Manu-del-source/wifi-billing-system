export type ConnectionIssue = "SIMULATOR_ONLY"|"SIMULATOR_DISABLED"|"HOST_NOT_ALLOWED"|"SECURE_TRANSPORT_REQUIRED"|
  "CERTIFICATE"|"AUTHENTICATION"|"PERMISSION"|"TIMEOUT"|"UNREACHABLE"|"CONNECTION_REFUSED"|"CONFIGURATION"|"UNKNOWN";

// Return fixed, actionable text rather than upstream exception strings,
// which can contain management details or sensitive credentials.
export function connectionDiagnostic(error:unknown):{code:ConnectionIssue;message:string} {
  const e=error as {message?:unknown;code?:unknown}|null;
  const raw=(typeof e?.message==="string"?e.message:String(error??""))+" "+(typeof e?.code==="string"?e.code:"");
  const match=(pattern:RegExp)=>pattern.test(raw);
  if(match(/lab can only use the simulated router/i)) return {code:"SIMULATOR_ONLY",message:"This backend is in simulator mode. Use the separate physical-router check configuration for hardware."};
  if(match(/simulator disabled/i)) return {code:"SIMULATOR_DISABLED",message:"The simulated router is not available in hardware mode. Add your physical router instead."};
  if(match(/configured allowlist/i)) return {code:"HOST_NOT_ALLOWED",message:"Add the exact management hostname or IP to ROUTER_ALLOWED_HOSTS in the private backend environment, then recreate the backend."};
  if(match(/requires TLS or a private encrypted/i)) return {code:"SECURE_TRANSPORT_REQUIRED",message:"Use API-SSL with certificate verification, or a separately secured management tunnel. Do not expose the plain API."};
  if(match(/certificate|cert_|self.signed|tls|ssl|handshake|altname|ERR_TLS|UNABLE_TO_VERIFY|DEPTH_ZERO/i)) return {code:"CERTIFICATE",message:"Check the API-SSL certificate, its hostname/IP and the trusted CA inside the backend container. Do not disable verification."};
  if(match(/not enough permissions|permission denied|not permitted|forbidden/i)) return {code:"PERMISSION",message:"Verify that the dedicated RouterOS API user has the required read, write and api permissions."};
  if(match(/invalid user|invalid password|login failure|login failed|authentication|incorrect password|bad password|invalid credentials/i)) return {code:"AUTHENTICATION",message:"Verify the dedicated API username, password, group and allowed source address in RouterOS."};
  if(match(/ECONNREFUSED|connection refused/i)) return {code:"CONNECTION_REFUSED",message:"Verify API-SSL is enabled on the correct port and the management firewall permits the billing backend."};
  if(match(/timed?\s*out|timeout|ETIMEDOUT/i)) return {code:"TIMEOUT",message:"Check the cable, management IP, route and firewall. The router did not respond within the connection deadline."};
  if(match(/ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|network unreachable|no route|connection interrupted|connection closed|ECONNRESET/i)) return {code:"UNREACHABLE",message:"Check the management network, hostname resolution and backend connectivity to the router."};
  if(match(/malformed encrypted payload|unable to authenticate data|unsupported state/i)) return {code:"CONFIGURATION",message:"The stored router credential could not be read. Check the original backend encryption key or configure the router credentials again."};
  return {code:"UNKNOWN",message:"The router connection could not be confirmed. Follow the connection guide and check RouterOS logs without sharing passwords or private keys."};
}
