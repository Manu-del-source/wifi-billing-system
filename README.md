# Sokoni Net — WiFi and Fibre ISP Billing

Multi-tenant ISP billing for Kenya, with **PPPoE (fixed fibre/ONT/CPE)** and
**MikroTik Hotspot (captive portal)** in one dashboard.

## Current billing workflow

- Create time-based internet packages marked PPPoE, Hotspot or Both. Configure
  download/upload rates in Kbps, price in KES and validity in minutes.
- Register a customer, set their verified status to Active, and create a
  connection on a configured MikroTik device. Every connection gets its own
  network username and encrypted password, separate from the dashboard login.
- Record and approve cash/bank/manual payments, or send an M-Pesa STK Push.
  STK success is independently queried from Daraja before service is credited.
  Payment completion and subscription extension are transactional and idempotent.
- A database-backed reconciliation worker provisions RouterOS users/profiles,
  retries router failures and disables expired or suspended users, removes
  active sessions and clears hotspot cookies. Early renewals extend the
  existing expiry; expired renewals start from payment confirmation.
- PPPoE customers can renew at `/portal`. Hotspot guests visit
  `/hotspot/login?router=<router-id>`, choose a real package or redeem a
  single-use voucher, and submit their network credentials to the configured
  HTTPS router login page.
- Routers displays live PPPoE and hotspot sessions directly from RouterOS.
  The overview distinguishes accounts enabled by the last successful router
  sync from actual online sessions.

## Local development

Requires Node.js 20+, npm, and PostgreSQL.

```bash
cd backend
cp .env.example .env
# Set DATABASE_URL and sandbox Daraja credentials if testing real STK.
npm ci
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed             # development-only demo data, do not use live
npm run dev
```

In another terminal:

```bash
cd frontend
cp .env.example .env.local
npm ci
npm run dev
```

Open `http://localhost:3000/login` and use the development-only
`admin@demo-isp.co.ke` / `ChangeMe123!` account. The frontend uses the API
at `http://localhost:4000/api` locally. Swagger is at `/api-docs`.

## Production single-ISP deployment

**Do not launch to paying customers until the hardware/payment acceptance tests
below pass.** This repository does not configure the fibre network, obtain an
upstream service, configure the OLT, or replace an ISP's network operator.

1. Copy root `.env.example` to `.env`; generate a unique URL-safe
   PostgreSQL password. Copy `backend/.env.example` to `backend/.env`.
2. Generate independent strong random `JWT_ACCESS_SECRET`,
   `JWT_REFRESH_SECRET`, and `ENCRYPTION_KEY` (at least 32 characters each).
   Keep the encryption key stable and backed up securely. Set `CORS_ORIGINS`
   to the public HTTPS billing origin and `ROUTER_ALLOWED_HOSTS` to the
   comma-separated exact management IPs/hostnames assigned to your MikroTik
   devices. Use trusted TLS API-SSL certificates or a private encrypted
   management tunnel (e.g. WireGuard). Never expose router management to
   subscribers or the public internet.
3. Start Docker Compose. It publishes only Nginx at
   `127.0.0.1:8080`, keeps PostgreSQL and the API on the internal network,
   and applies migrations before starting the backend. Put a trusted
   HTTPS reverse proxy in front of that address. Make sure proxy forwarding
   and `TRUST_PROXY_HOPS` match your actual topology (the Compose default
   assumes Nginx overwrites the forwarded client IP); do not expose the API
   directly. Use HTTPS for the app and RouterOS captive login.
4. Set `ISP_NAME`, `ISP_SLUG`, `ISP_CONTACT_PHONE`, `ADMIN_EMAIL` and
   a unique strong `ADMIN_PASSWORD` in backend environment. Run:
   `docker compose exec backend npm run prisma:seed`.
   Production seed creates one real ISP and an ADMIN account only; no demo data.
   Copy the printed tenant ID to `MPESA_TENANT_ID` for the ISP using the
   configured Daraja account. Remove the bootstrap password from the environment
   after initial creation and restart containers as needed.
5. Configure approved Daraja merchant credentials, shortcode, passkey,
   `MPESA_ENV`, and the public callback
   `https://billing.example.com/api/payments/mpesa/callback`. Restart
   the backend after changing environment values. The current STK integration
   uses a **single** configured PayBill merchant per deployment; it does not
   automatically manage a different merchant for each tenant.
6. Log in, configure the router and create real packages. Refer to the MikroTik
   integration guide below.

### Existing installations

The repository previously had no committed migrations. The first migration
represents the original database schema; the second adds connections and billing
links. On a new database use `prisma migrate deploy`. On an existing database
back it up, compare the database schema with the baseline, and only if it
matches exactly mark the baseline applied
(`npx prisma migrate resolve --applied 20261214170000_initial`) before
deploying the additive migration. Do not reset or delete existing production data.
Legacy subscription/payment rows are kept but are not automatically converted
into live router identities. Reconcile them with your operator before activating
existing customers.

## MikroTik setup

The application manages subscriber identities, not physical interfaces,
address pools or routing. Set up the network first on your own RouterOS lab or
production edge router with safe management access. Recommended RouterOS 7,
with separate subscriber VLANs/bridges for fixed fibre and hotspot access.

### PPPoE (FTTH)

- Configure your WAN/upstream, routing, NAT where needed, firewall and DNS.
- Enable a PPPoE server on the subscriber-facing interface/bridge/VLAN. Create
  a dedicated remote IP pool with enough addresses; choose the router's
  PPPoE local IP. Configure the ONU/CPE in bridge mode where appropriate and
  configure PPPoE credentials on the customer's router.
- In Sokoni Net → Routers, configure the local IP and **existing** remote pool
  name. Test the API connection. Create a monthly/time-based PPPoE plan with
  one simultaneous PPP session. Create a subscriber connection, provide
  credentials securely, and pay/approve the package.
- Check traffic passes at exactly the expected upload/download rate, that
  simultaneous authentication is rejected, and that suspension/expiry removes
  access. Ensure RouterOS FastTrack and other bypass rules do not bypass
  subscriber queues.

### Hotspot

- Configure the RouterOS hotspot server, address pool, captive portal DNS
  name, TLS certificate, firewall and DHCP on the hotspot-facing VLAN/bridge.
  Ensure the hotspot uses HTTPS form authentication; do not use an HTTP-only
  password form, trial bypass or an independent unrestricted IP binding.
- In Routers, enter the **existing** hotspot server name and trusted HTTPS
  RouterOS login URL (e.g. `https://wifi.example.com/login`). Set MikroTik
  captive redirect to the billing page
  `https://billing.example.com/hotspot/login?router=<router-id>`.
  The router ID is available in the Hotspot portal link in the dashboard.
  The walled garden must allow the billing HTTPS origin and required DNS,
  including its static assets and API. Ensure the actual router login URL
  performs RouterOS authentication rather than redirecting back to billing.
- Buy a package through STK or generate a single-use voucher. The page waits
  for verified payment and successful provisioning before offering the router
  login form. Existing users can reconnect with their network credentials.
- Verify guest isolation, correct bandwidth, expiry, and simultaneous-session
  limits with real client devices.

Official RouterOS references: [PPP AAA](https://help.mikrotik.com/docs/spaces/ROS/pages/132350049/PPP%2BAAA),
[Hotspot customisation](https://help.mikrotik.com/docs/spaces/ROS/pages/87162881/Hotspot%2Bcustomisation),
[RouterOS API](https://help.mikrotik.com/docs/spaces/ROS/pages/47579160/API).

## Pre-launch acceptance checklist

- [ ] Fresh database migrates; create tenant admin without demo accounts.
- [ ] Router API-SSL or encrypted management tunnel works and is not publicly reachable.
- [ ] PPPoE authenticates on the actual CPE; verify speed, expiry, reconnect and renewal.
- [ ] Hotspot client uses voucher and live M-Pesa sandbox STK; inspect login,
      captive redirect, speed and expiry.
- [ ] Try failure, cancellation, repeated callbacks and pending payment recovery.
      A transport timeout after sending STK requires merchant reconciliation;
      never blindly resend if the customer's money may have moved.
- [ ] Network outage/recovery: inspect retry status and verify router access
      after restoration. Set alerting for failed syncs, maintain backups,
      and run the always-on Node API worker on a reliable server near
      or securely connected to the edge router.
- [ ] Enforce real firewall/VLAN isolation; load test at target subscriber count.
- [ ] Provide actual ISP terms/privacy policy, KYC process and support contact.

## Scope and limitations

- Supported now: fixed-duration, speed-limited prepaid plans; Hotspot
  simultaneous users and one PPPoE connection per network identity.
  Data caps, FUP, burst, night-only plans and advanced RADIUS accounting
  are rejected rather than silently unenforced. Historical session accounting,
  device-specific binding, automated refund/payout, and automatic card/Airtel
  integrations are not completed. Existing SMS/WhatsApp/email scaffolds
  still require separate configuration and testing.
- Direct RouterOS local-auth is the current architecture, not FreeRADIUS.
  The backend reconciles expiry and suspension periodically; a disconnected
  backend cannot instantly revoke a router's local credentials, even though
  RouterOS session timeouts limit a currently active session. A client may
  reconnect while the router is unable to reach the billing worker. For
  strict outage-safe central authorization and large multi-router deployments,
  add and validate an external RADIUS architecture before launch.
- Keep one API worker instance initially; account changes are DB row-locked,
  but retry throughput and RouterOS API behavior must be load-tested.
- M-Pesa verification and RouterOS commands have automated tests with doubles;
  live Daraja and physical network access must be validated separately.

## Automated checks

```bash
cd backend && npm ci && npx prisma generate && npm test && npm run build
# dedicated throwaway PostgreSQL DB whose name ends in _test:
DATABASE_URL=postgresql://postgres:password@localhost:5432/wifi_billing_test npx prisma migrate deploy
DATABASE_URL=postgresql://postgres:password@localhost:5432/wifi_billing_test npm run test:integration
cd ../frontend && npm ci && npm run build
```

CI runs builds, RouterOS-policy tests and integration tests against an isolated
PostgreSQL service. It never deploys to an ISP or payment provider.
