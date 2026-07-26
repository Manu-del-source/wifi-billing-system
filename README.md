# Sokoni Net — WiFi Billing & Hotspot Management System

A multi-tenant billing and hotspot management platform for ISPs, cyber cafés,
estates, hotels, schools, and public WiFi providers in Kenya. Built as a
production-shaped foundation: real auth, real M-Pesa/Daraja integration code,
real MikroTik RouterOS integration code, a full data model, and a premium
dashboard UI — ready to connect to live credentials and hardware.

## Stack

| Layer      | Technology |
|------------|------------|
| Frontend   | Next.js 14 (App Router) · TypeScript · Tailwind CSS · Framer Motion · Recharts |
| Backend    | Node.js · Express · TypeScript |
| Database   | PostgreSQL via Prisma ORM |
| Auth       | JWT (access + rotating refresh tokens) · bcrypt · 2FA (TOTP) scaffold |
| Real-time  | Socket.IO |
| Payments   | Safaricom Daraja API (STK Push, B2C, C2B) |
| Networking | MikroTik RouterOS API |
| Docs       | Swagger / OpenAPI at `/api-docs` |
| Deployment | Docker Compose + Nginx |

## Project layout

```
wifi-billing-system/
├── backend/           Express API — see backend/src/modules for each domain
├── frontend/           Next.js dashboard, captive portal, customer portal
├── nginx/              Reverse proxy config for the combined deployment
└── docker-compose.yml  Postgres + backend + frontend + nginx, wired together
```

## Quick start (local development)

**1. Database + backend**

```bash
cd backend
cp .env.example .env          # fill in at least JWT secrets + DATABASE_URL
npm install
npx prisma generate
npx prisma migrate dev --name init
npx prisma db seed            # creates a demo tenant + super admin + packages
npm run dev                   # http://localhost:4000, docs at /api-docs
```

Seeded logins (change these immediately in production):
- **Super Admin:** `superadmin@wifibilling.co.ke` / `ChangeMe123!`
- **Demo ISP Admin:** `admin@demo-isp.co.ke` / `ChangeMe123!`

**2. Frontend**

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev                   # http://localhost:3000
```

Visit `/login` for the admin dashboard, `/hotspot/login` for the branded
captive portal, and `/portal` for the customer self-service view.

**3. Everything together (Docker)**

```bash
docker compose up --build
```

This brings up Postgres, the API, the dashboard, and an Nginx reverse proxy
on port 80 — `/api/*` and `/socket.io/*` route to the backend, everything
else to the frontend.

## What's fully wired vs. what needs your credentials/hardware

This is a real, working codebase — not a mockup — but two integrations are
inherently unable to be "finished" without live external accounts:

- **M-Pesa (Daraja):** `backend/src/modules/payments/mpesa.service.ts`
  implements OAuth, STK Push, callback parsing, and B2C against Safaricom's
  actual API shape. Drop your Daraja consumer key/secret/shortcode/passkey
  into `.env` (sandbox credentials work immediately) and payments flow
  end-to-end, including auto-activating the customer's package.
- **MikroTik RouterOS:** `backend/src/modules/routers/mikrotik.service.ts`
  connects over the RouterOS API to test connectivity, list active
  hotspot/PPPoE sessions, provision users, and apply bandwidth queues. It
  needs a reachable router with the API service enabled to actually connect —
  point `host`/`apiUsername`/`apiPassword` at a real (or test-lab) MikroTik
  device via the Routers page. Note the `node-routeros` package is no longer
  actively maintained upstream; it still works, but if you outgrow it,
  swapping in a maintained RouterOS API client is a drop-in replacement
  behind this same service file.

Everything else — auth, RBAC, customers/KYC, packages, vouchers, invoices,
reports, audit logs, notifications queueing — runs against your own Postgres
database with no external dependency.

SMS is wired to Africa's Talking; WhatsApp and email are stubbed with clear
`// TODO`-style hooks in `notifications.service.ts` for you to drop in a
provider (Twilio/Meta Cloud API for WhatsApp, nodemailer + your SMTP for
email).

## Design system

The UI follows a "signal" visual language grounded in the product itself:
teal (`#05C7A6`) reads as "online," used sparingly against a deep navy/near-
black surface; indigo and amber cover secondary and attention states. Sora
carries display type, Inter carries body text, and JetBrains Mono is used
for tabular/numeric data (amounts, MAC addresses, receipt numbers) so
columns align. The captive portal and login screens share a signature
"signal pulse" animation — concentric rings behind the WiFi mark — tying the
brand to what the product actually does (broadcasting connectivity).

## Security notes for production

- Set strong, unique `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and
  `ENCRYPTION_KEY` values — the last one encrypts router passwords and
  M-Pesa secrets at rest.
- Put this behind HTTPS (terminate TLS in front of the provided Nginx config
  or a managed load balancer) before handling real M-Pesa callbacks or
  customer KYC data.
- Rotate the seeded demo passwords immediately.
- The rate limiters in `middleware/rateLimiter.ts` are conservative defaults
  — tune them to your expected traffic.

## Extending it

- New report → add a query to `reports.routes.ts` and a card to the Reports
  page; the CSV export endpoint already generalizes to any tabular data.
- New payment method → add an enum value in `schema.prisma`, a case in the
  payments routes, and a UI action on the Payments page.
- New role permission → adjust `requireRole(...)` calls; roles are enforced
  centrally in `middleware/auth.ts`.
