# Launch & Cutover Readiness Checklist (Phase 8)

Source: V1.3 Sections 20, 22 & Annex 07–09.  
**Production requires explicit owner sign-off after staging UAT, security review, and backup restore drill.**

## 1. Automated Verification Gates (CI Green)
- [x] `pnpm verify` passes (`build:packages`, `typecheck`, `lint`, `test`, `build`).
- [x] Secret hygiene scan clean (zero live keys or credentials in repo).
- [x] Unit & integration suite covers `T01`–`T13`, `V3-01`–`V3-06` logic, `C01`–`C12` rules, Razorpay HMAC verification, and 4-courier orchestration (Blue Dart, Delhivery, Shiprocket, Shipmozo).
- [x] Non-root multi-stage Dockerfiles (`infrastructure/docker/Dockerfile.api`, `Dockerfile.storefront`, `Dockerfile.admin`) + hardened `docker-compose.staging.yml` & `Caddyfile`.
- [x] Live browser E2E QA completed across Storefront, Checkout, Guest GST Invoice, Branded `/track`, Warehouse scan-to-pack, 4×6 shipping labels, packing slips, and GSTR-1 CSV export.

## 2. Pre-Launch Staging & External Provider Gates (Requires Live Credentials in `.env`)
- [ ] Configure live **Razorpay** keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) — Storefront automatically upgrades from Sandbox Modal to real `checkout.js` modal once `RAZORPAY_KEY_ID` is set. Register `POST /v1/webhooks/razorpay`.
- [ ] Configure live **Courier API** credentials from `.env.example` for enabled carriers and register tracking webhooks:
  - **Blue Dart**: `BLUEDART_API_URL`, `BLUEDART_JWT_TOKEN`, `BLUEDART_LOGIN_ID`, `BLUEDART_LICENCE_KEY`, `BLUEDART_WEBHOOK_SECRET` → `POST /v1/webhooks/couriers/bluedart`
  - **Delhivery**: `DELHIVERY_API_URL`, `DELHIVERY_API_TOKEN`, `DELHIVERY_PICKUP_LOCATION`, `DELHIVERY_WEBHOOK_SECRET` → `POST /v1/webhooks/couriers/delhivery`
  - **Shiprocket**: `SHIPROCKET_API_URL`, `SHIPROCKET_TOKEN`, `SHIPROCKET_PICKUP_LOCATION`, `SHIPROCKET_WEBHOOK_SECRET` → `POST /v1/webhooks/couriers/shiprocket`
  - **Shipmozo**: `SHIPMOZO_API_URL`, `SHIPMOZO_PUBLIC_KEY`, `SHIPMOZO_PRIVATE_KEY`, `SHIPMOZO_WAREHOUSE_ID`, `SHIPMOZO_WEBHOOK_SECRET` → `POST /v1/webhooks/couriers/shipmozo`
- [ ] Configure **MSG91 / AiSensy / SES** transactional notification keys and exact Jaipur/Jodhpur street addresses & phone numbers on `/stores`.
- [ ] Close remaining items in [open-decisions.md](../spec/open-decisions.md) (brand ICC logo, real studio pack photography URLs on `StorefrontProduct.imageUrl`, commercial rules).
- [ ] Run `npx playwright test tests/e2e/storefront-checkout.spec.ts` across 390px and 1440px viewports against staging.
- [ ] Execute k6 peak load test (`tests/load/k6-smoke.js`) against staging (never live payment gateways) for 1,000 orders/day burst profile.
- [ ] Run PostgreSQL backup & PITR restore drill in India-region staging; verify RPO ≤ 5 min / RTO ≤ 30 min.
- [ ] Complete independent OWASP ASVS L2 penetration test and remediate any critical/high findings.

## 3. Cutover & Rollback Plan
1. Provision PostgreSQL 16 + Redis + Docker stack via `docker compose -f infrastructure/docker/docker-compose.staging.yml up -d --build` (with production domains in `infrastructure/docker/Caddyfile`), run `pnpm db:migrate` (**never** run `pnpm db:seed` in production).
2. Verify `/health` and `/ready` on India-region production cluster; verify Cloudflare WAF/CDN and private `no-store` headers on checkout/tracking.
3. Run controlled ₹1 live Razorpay UPI payment + refund + live Courier AWB + 4×6 thermal label + branded `/track` + GSTR-1 CSV export smoke test.
4. **Rollback Trigger:** Payment verification errors, stock reservation mismatch, or P0 checkout outage → revert traffic to previous immutable release image and restore expand/contract compatible state per [debugging-and-recovery.md](debugging-and-recovery.md).
