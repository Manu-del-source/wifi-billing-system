#!/usr/bin/env bash
# Run from the repository: bash scripts/setup-lab.sh
set -eu
cd "$(dirname "$0")/.."
umask 077
if [[ -e .env || -e backend/.env ]]; then
  echo 'Existing environment files found. Refusing to overwrite them; use a fresh clone for the lab.'
  exit 1
fi
command -v openssl >/dev/null || { echo 'Install openssl first.'; exit 1; }
read -r -p 'Lab administrator email: ' email
[[ "$email" =~ ^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || { echo 'Enter a valid email.'; exit 1; }
password=$(openssl rand -hex 18)
db=$(openssl rand -hex 24)
printf 'POSTGRES_PASSWORD=%s\n' "$db" > .env
cat > backend/.env <<ENV
NODE_ENV=development
PORT=4000
DATABASE_URL=postgresql://postgres:$db@localhost:5432/wifi_billing
JWT_ACCESS_SECRET=$(openssl rand -hex 32)
JWT_REFRESH_SECRET=$(openssl rand -hex 32)
ENCRYPTION_KEY=$(openssl rand -hex 32)
CORS_ORIGINS=http://localhost:8080
MPESA_ENV=sandbox
ROUTER_SIMULATOR=true
PAYSTACK_MODE=test
PAYSTACK_SECRET_KEY=
PAYSTACK_TENANT_ID=
PAYSTACK_WEBHOOK_SECRET=
PAYSTACK_RETURN_ORIGIN=http://localhost:8080
ADMIN_EMAIL=$email
ADMIN_PASSWORD=$password
ISP_NAME=Sokoni Net Lab
ISP_SLUG=sokoni-lab
ISP_CONTACT_PHONE=254700000000
ENV
echo 'Lab credentials generated in backend/.env (keep private).'
echo 'Run: docker compose -p sokoni-lab -f docker-compose.yml -f compose.lab.yml up -d --build'
echo 'Then: docker compose -p sokoni-lab -f docker-compose.yml -f compose.lab.yml exec backend npm run prisma:seed'
echo 'Open http://localhost:8080 and sign in using ADMIN_EMAIL and ADMIN_PASSWORD from backend/.env.'
