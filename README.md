# Sokoni Net — WiFi and Fibre ISP Billing

Multi-tenant ISP billing for Kenya, with **PPPoE (fixed fibre/ONT/CPE)** and
**MikroTik Hotspot (captive portal)** in one dashboard.

## Current billing workflow

- Create time-based internet packages marked PPPoE, Hotspot or Both. Configure
  download/upload rates in Kbps, price in KES and validity in minutes.
- Register a customer, set their verified status to Active, and create a
  connection on a configured MikroTik device. Every connection gets its own
  network username and encrypted password, separate from the dashboard login.
- Open Paystack hosted checkout for both PPPoE and hotspot, record and approve
  cash/bank/manual payments, or send an optional direct M-Pesa STK Push.
  Provider success is independently queried before service is credited.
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

## Laptop lab (no VPS and no real router needed)

This is a **test-only** environment. The in-memory RouterOS configuration
simulator exercises the same provisioning code as MikroTik, but does not
deliver internet, authenticate real devices or simulate traffic. It cannot run
in production or with live Paystack/Daraja configuration. Never migrate this
lab database into your live ISP.

On a 64-bit Linux laptop install Git, OpenSSL, Docker Engine and the Docker
Compose plugin. About 6 GB RAM and 10 GB free disk is a practical starting
point, not a guaranteed minimum; the first image build may be slow. For a
low-memory machine, use native Node.js and PostgreSQL instead (below).

From a fresh clone:

```bash
git clone https://github.com/Manu-del-source/wifi-billing-system.git
cd wifi-billing-system
bash scripts/setup-lab.sh
docker compose -p sokoni-lab -f docker-compose.yml -f compose.lab.yml up -d --build
docker compose -p sokoni-lab -f docker-compose.yml -f compose.lab.yml exec backend npm run prisma:seed
```

Open http://localhost:8080/login. Enter the ADMIN_EMAIL and generated
ADMIN_PASSWORD in the private `backend/.env`. The seed prints the ISP tenant
ID and the captive portal URL. Create a connection for the Lab Subscriber using
the simulated router and choose the matching one-minute PPPoE/hotspot plan.
Record a manual payment, approve it, then watch it become enabled and expire.
For vouchers, generate a hotspot voucher and redeem it at the printed URL.
The simulator has no real network login page. Repeat with both connection types.
Stop the lab with `docker compose -p sokoni-lab -f docker-compose.yml -f compose.lab.yml down`
(without `-v` to retain data).

### Testing Paystack without real money

1. Create/enter your Paystack business dashboard and switch to **Test Mode**.
   Get the test secret key. Do not paste payment secrets into chat or GitHub.
2. Edit private `backend/.env`: set `PAYSTACK_SECRET_KEY=sk_test_...`,
   `PAYSTACK_TENANT_ID` to the seeded tenant ID, and `PAYSTACK_MODE=test`.
   For checkout from the laptop use `PAYSTACK_RETURN_ORIGIN=http://localhost:8080`.
   Open the app from this same origin to preserve the hotspot purchase session.
3. Recreate the backend container to apply env file changes:
   `docker compose -p sokoni-lab -f docker-compose.yml -f compose.lab.yml up -d --force-recreate backend`.
   Open Payments or the subscriber portal, enter a valid email and use Paystack
   test checkout. Only test channels available to the merchant can be used.
4. The worker polls Paystack even if no webhook is available. If you need to
   test webhooks, optionally expose the lab **temporarily** via a test HTTPS
   tunnel such as Cloudflare Quick Tunnel. Set the tunnel's HTTPS origin in
   `PAYSTACK_RETURN_ORIGIN` and `CORS_ORIGINS`, recreate the backend, and
   start checkout from that same HTTPS origin. In Paystack configure
   `https://YOUR-TEST-HOST/api/payments/paystack/webhook`. If your dashboard
   issues a timestamped webhook signing secret, set `PAYSTACK_WEBHOOK_SECRET`;
   otherwise legacy signatures use the test API secret. Stop the tunnel after
   testing; do not use a public tunnel with default demo accounts or in a live ISP.

The application never accepts a payment solely from a browser return or an
unverified webhook. It checks the transaction reference, currency, amount in
minor units, test/live domain and independently verified status. If checkout
initialization has an uncertain outcome, it retains the reference for
reconciliation instead of blindly retrying. Reversals are recorded for
operator review; access already granted is **not automatically clawed back**.

## Local development

Requires Node.js 20+ (a maintained LTS version recommended), npm, and PostgreSQL.
For the simulator set `ROUTER_SIMULATOR=true`, `PAYSTACK_MODE=test`,
unique ADMIN_EMAIL/ADMIN_PASSWORD and ISP_NAME/ISP_SLUG/ISP_CONTACT_PHONE
in the backend environment before seeding. Use private test data only.
For native frontend development set `PAYSTACK_RETURN_ORIGIN=http://localhost:3000`.

```bash
cd backend
cp .env.example .env
# Set DATABASE_URL and unique secrets; follow the lab section for Paystack.
npm ci
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed             # simulator seed if enabled; otherwise legacy demo data
npm run dev
```

In another terminal:

```bash
cd frontend
cp .env.example .env.local
npm ci
npm run dev
```

Open `http://localhost:3000/login` and use the administrator created by
the selected seed. The old default demo login is for isolated local testing only. The frontend uses the API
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
   Copy the printed tenant ID to `PAYSTACK_TENANT_ID`, and optionally
   `MPESA_TENANT_ID` for the ISP using Daraja. Remove the bootstrap password from the environment
   after initial creation and restart containers as needed.
5. Configure an approved Paystack Kenya merchant with `PAYSTACK_MODE=live`,
   `PAYSTACK_SECRET_KEY=sk_live_...`, `PAYSTACK_RETURN_ORIGIN=https://billing.example.com`,
   and the HTTPS webhook `https://billing.example.com/api/payments/paystack/webhook`.
   Set `PAYSTACK_WEBHOOK_SECRET` if using timestamped signatures.
   Keep `ROUTER_SIMULATOR=false` and use a new live database. Enable the payment
   channels approved for your merchant. Optionally configure approved Daraja merchant credentials, shortcode, passkey,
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
- [ ] Hotspot client uses voucher and Paystack test checkout; inspect login,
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
- Paystack and Daraja verification and RouterOS commands have automated tests with doubles;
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

### Additional launch acceptance checks

- Run an actual Paystack test transaction and a controlled live transaction with
  separately configured credentials. Verify payment reference, amount and method
  in the merchant dashboard; exercise duplicated/lost callbacks and reversals.
- Configure the router's captive-portal walled garden to allow the HTTPS billing
  origin and the actual hosted Paystack checkout/payment-channel dependencies before
  login; test on actual hotspot clients. Never broadly open arbitrary internet
  access to make checkout work.
- Use a dedicated, always-on host (a local Linux computer can work if it remains
  running), stable LAN IP, secure public HTTPS origin for payments, reliable
  electricity/internet, network isolation, backups and monitoring. A sleeping
  or disconnected laptop cannot run the expiry or reconciliation worker.
- A router-local absolute expiry policy, RADIUS accounting, quotas/FUP/burst
  enforcement and production-scale/load testing are not implemented by this
  update. Do not rely on session timeout alone for expired customers while the
  host is offline. Live deployment remains blocked until network acceptance.

## PPPoE expired-customer renewal portal

The customer-facing page is `/renew?router=<router-id>`. The **Routers &
Network** dashboard includes the link for each configured PPPoE router. Hotspot
customers still use their separate hotspot portal. The new page:

- Identifies the connection with the registered Kenyan mobile number **and
  network password**. Phone-only lookup would expose subscriber information;
  we do not require a paid SMS provider in the laptop lab. The ISP must give
  the subscriber their network password privately. A future OTP service may
  replace it; OTP is not implemented.
- Offers compatible active fixed-duration PPPoE/Both packages at the
  customer's existing contracted download/upload speed. Customers can buy a
  different duration, but not change their bandwidth tier. The assigned package
  remains their default; the selected purchase's package, price and minutes are
  recorded separately. The server determines the amount and entitlement.
- Uses Paystack hosted checkout; the return page checks the stored payment
  and router status. Browser redirects never grant access. If the captive
  mini-browser does not retain the session when opening checkout externally,
  reopen the renewal link, authenticate again and check the connection.
- Shows **Renewal access only** separately from paid service in the admin
  connections view. This is the last successfully applied router state, not
  proof of actual packet filtering.

### Test on your laptop (existing lab database)

After merging this update, rebuild the existing lab without removing its volumes:

```bash
git pull --ff-only origin main
sudo docker compose -p sokoni-lab -f docker-compose.yml -f compose.lab.yml up -d --build
sudo docker compose -p sokoni-lab -f docker-compose.yml -f compose.lab.yml exec backend npm run prisma:seed
sudo docker compose -p sokoni-lab -f docker-compose.yml -f compose.lab.yml restart nginx
```

The seed is idempotent and adds a five-minute PPPoE package at the same test
speed. In the admin **Routers & Network** tab, enable restricted PPPoE renewal
in the simulated router's Access settings (new seeded routers enable this by
default). Open **PPPoE renewal portal**. Create a PPPoE connection for the lab
subscriber using the one-minute plan, record and approve a test manual payment,
and wait until expiry. Verify the admin view shows renewal-only, then enter the
subscriber's registered phone and network password on the renewal page.
Choose a duration and use only Paystack test mode. After provider verification
the simulated paid profile should return. The simulator cannot test traffic,
DNS, captive detection, NAT or firewall behavior.

### Physical RouterOS renewal access — operator acceptance required

**Disabled by default on physical routers.** The application deliberately does
not install a firewall, change routing or intercept HTTPS automatically. The
network operator must first create and test an isolated PPP profile called
`sokoni-renewal`. It must use its own non-overlapping address pool (different
from the paid PPPoE pool), valid local address, an interface list named
`sokoni-renewal`, `only-one=yes`, `use-ipv6=no`, `use-mpls=no`, and no
bridge attachment. Use a bounded rate limit appropriate for renewal traffic.
The application checks these profile fields, switches expired previously-paid
PPPoE users to that profile, disconnects old paid sessions, and restores the
paid profile only after payment/renewal. A missing/unsafe profile leaves the
managed secret disabled and schedules a retry.

The profile does not itself restrict internet traffic. Configure firewall rules
**in an isolated router lab first**, using the interface list and dedicated
pool on your own equipment. Before enabling:

1. Allow the restricted profile to use only the necessary dedicated DNS
   resolver and HTTPS billing origin plus the exact approved payment-channel
   dependencies. Avoid broad shared CDN IP allowances or unrestricted DNS
   forwarding; ensure the resolver cannot be used as an arbitrary tunnel.
2. Block all other forwarding and management access from renewal subscribers,
   including inter-subscriber routes and IPv6. Make these restrictions effective
   before any general established/related or FastTrack rules; check both
   directions, connection tracking, alternate VLAN paths and router services.
3. Configure a reachable renewal hostname with valid TLS and a trusted billing
   origin. If desired, configure a separate HTTP captive-detection redirect to
   `/renew?router=<router-id>` on that origin for restricted subscribers.
   Ordinary HTTPS cannot be transparently redirected without TLS errors; do
   not intercept or impersonate other sites. Captive popups are
   client-dependent; provide a direct renewal URL as fallback.
4. Test from real expired PPPoE clients on the target RouterOS version: access
   to renewal and supported Paystack channels works without mobile data; all
   other internet, management, IPv6 and lateral traffic is denied; paid
   clients are unaffected. Test reconnects, suspended/deactivated customers,
   payment failure and restoration. Document the exact production topology.
5. Only after passing those checks, put this router's exact UUID in
   `PPPOE_RENEWAL_APPROVED_ROUTERS` in the private backend environment and
   recreate the backend. Then enable restricted PPPoE renewal under that
   router's Access settings. If the guard is absent, physical accounts remain
   disabled at expiry. Revoke approval and turn off the setting if firewall
   isolation changes or fails.

Automatic captive-detection redirects, real packet filtering, live Paystack
channel reachability, and offline absolute expiry on the router are not
verified by the software tests. Do not enable this on a customer network until
the above physical acceptance tests pass.

## In-app connection help and physical-router check

Open **Routers → Connection guide** (also under **Connection help** in the
dashboard sidebar) for interactive preparation checklists and troubleshooting
for both MikroTik connection types. The checkboxes track manual progress only;
the guide does not modify physical interfaces or firewall rules. The router
connection test now returns a sanitized error category and specific recovery
instructions; successful simulator tests are labeled simulated.

For isolated testing of an actual MikroTik (not a customer network), first
configure its dedicated management user, API-SSL certificate, routing and
firewall. Set `ROUTER_ALLOWED_HOSTS` to the exact approved router IP / hostname
in your private `backend/.env`. Stop the laptop simulator project without
deleting its volumes, and use a distinct project and database:

```bash
sudo docker compose -p sokoni-lab -f docker-compose.yml -f compose.lab.yml stop
sudo docker compose -p sokoni-router-check -f docker-compose.yml -f compose.router-check.yml up -d --build
sudo docker compose -p sokoni-router-check -f docker-compose.yml -f compose.router-check.yml exec backend npm run prisma:seed
```

The hardware-check override forces simulator off, requires production-strength
secrets and verified API-SSL, and disables the Paystack and Daraja merchant
credentials. Never use this project for paying subscribers. The normal
production setup is separate. Do not point a test project at a production router
or database.

If the operator's API-SSL certificate is signed by a private CA, place **only the
public CA certificate in PEM format** at `router-ca.pem` and include the
optional read-only trust override:

```bash
sudo docker compose -p sokoni-router-check -f docker-compose.yml -f compose.router-check.yml -f compose.router-ca.yml up -d --build
```

Use the same file arguments when recreating the backend. Certificate validation
remains enabled. Do not share or mount the CA private key. The physical-router
test and certificate mount still require acceptance on your actual laptop and
RouterOS hardware.
