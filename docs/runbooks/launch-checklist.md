# Launch & Cutover Readiness Checklist (Phase 8)

Source: V1.3 Sections 20, 22 & Annex 07–09.  
**Production requires explicit owner sign-off after staging UAT, security review, and backup restore drill.**

## 1. Automated Verification Gates (CI Green)
- [x] `pnpm verify` passes (`build:packages`, `typecheck`, `lint`, `test`, `build`).
- [x] Secret hygiene scan clean (zero live keys or credentials in repo).
- [x] Unit & integration suite covers `T01`–`T13`, `V3-01`–`V3-06` logic, and `C01`–`C12` rules.
- [x] Non-root multi-stage Dockerfiles (`infrastructure/docker/Dockerfile.api`, `Dockerfile.storefront`, `Dockerfile.admin`).

## 2. Pre-Launch Staging & External Provider Gates (Requires Live/Sandbox Credentials)
- [ ] Close remaining items in [open-decisions.md](../spec/open-decisions.md) (brand ICC logo, Razorpay/Shiprocket/MSG91/AiSensy/SES accounts, commercial rules).
- [ ] Run Playwright E2E across 320/390/768/1024/1440px on Android Chrome, iOS Safari, and Desktop browsers.
- [ ] Execute k6 peak load test against staging (never live payment gateways) for 1,000 orders/day burst profile.
- [ ] Run PostgreSQL backup & PITR restore drill in India-region staging; verify RPO ≤ 5 min / RTO ≤ 30 min.
- [ ] Complete independent OWASP ASVS L2 penetration test and remediate any critical/high findings.
- [ ] Execute dry-run catalogue/customer consent migration and verify 301 URL redirect registry.

## 3. Cutover & Rollback Plan
1. Freeze legacy catalogue writes; run final delta migration and reconcile totals.
2. Verify `/health` and `/ready` on India-region production cluster; verify Cloudflare WAF/CDN and private `no-store` headers on checkout/tracking.
3. Run controlled ₹1 live Razorpay payment + refund + Shiprocket AWB + branded `/track` smoke test.
4. **Rollback Trigger:** Payment verification errors, stock reservation mismatch, or P0 checkout outage → revert traffic to previous immutable release image and restore expand/contract compatible state per [debugging-and-recovery.md](debugging-and-recovery.md).
