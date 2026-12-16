# Acceptance Test Matrix (P0 / V3 / C) — Executed Automated & Live 3-App Evidence

Source: V1.3 Sections 21, 25, 27 & Annex 07.  
Verified locally & in CI (`pnpm db:migrate && pnpm db:seed && pnpm verify` = **59/59 passing tests across 23 test files**, plus OpenAPI 3.1 contract completeness across 59+ endpoints, SQL migration checksums `0001`–`0002`, Annex 07 k6 load script `tests/load/k6-smoke.js`, Annex 07 Playwright E2E spec `tests/e2e/storefront-checkout.spec.ts`, and live 3-app E2E smoke verification across Commerce API `:9000`, all 14 Next.js Storefront routes `:3000`, and all 8 live-connected Admin SPA workspaces `:5173`). External live-account staging UAT, real-device Playwright execution, k6 staging load run, and independent pen-test remain explicit pre-production sign-off gates in [launch-checklist.md](../docs/runbooks/launch-checklist.md).

## Core P0 Matrix (`T01`–`T13`)
| ID | Scenario | Automated Evidence | Status |
|---|---|---|---|
| T01 | Browse home, category, product, search, cart with zero PIN gate | `full-journey-e2e.test.ts` + `facade-server.test.ts` + Storefront `/`, `/collections/[slug]`, `/products/[slug]`, `/cart` | Automated Pass |
| T02 | Checkout valid 6-digit PIN triggers auto-quote with ETA & fees | `phase4-checkout-payment.test.ts` + `full-journey-e2e.test.ts` + `/checkout` | Automated Pass |
| T03 | Unserviceable PIN blocks payment and preserves cart | `phase4-checkout-payment.test.ts` + `full-journey-e2e.test.ts` | Automated Pass |
| T04 | Serviceability API timeout shows `unknown`, allows safe retry, discards stale responses | `phase4-checkout-payment.test.ts` + `full-journey-e2e.test.ts` + `/checkout` UI | Automated Pass |
| T05 | Disabled courier excluded from quote, fallback, manual assignment, and invalidates stale quotes | `courier-policy.test.ts` + `full-journey-e2e.test.ts` + Admin `CourierPolicyWorkspace.tsx` | Automated Pass |
| T06 | Checkout idempotency & concurrent last-unit stock reservation race (zero oversell) | `commerce-core.test.ts` + `full-journey-e2e.test.ts` | Automated Pass |
| T07 | Payment recovery: Hosted Razorpay callback verify, duplicate webhook, amount mismatch exception, late capture queue | `signature.test.ts` + `extended-routes.test.ts` + `full-journey-e2e.test.ts` + `/checkout` | Automated Pass |
| T08 | Fulfillment: wrong SKU/lot rejected, QC required, AWB ≠ shipped, food return quarantine & explicit QC disposition | `phase5-fulfillment-finance.test.ts` + `extended-routes.test.ts` + Admin `WarehouseScanWorkspace.tsx` | Automated Pass |
| T09 | Tracking: split parcel, duplicate/out-of-order events, NDR/RTO resolution, IST timestamps, signed expiring guest token | `phase6-tracking-notifications.test.ts` + `full-journey-e2e.test.ts` + `/track` | Automated Pass |
| T10 | Identity & security: OTP replay/collision denied, cross-customer invoice IDOR & cross-branch fulfillment denied, MFA enforced, redacted audit trail | `packages/auth/src/index.test.ts` + `extended-routes.test.ts` + `full-journey-e2e.test.ts` + `db-and-audit.test.ts` | Automated Pass |
| T11 | Admin & CMS: Create & publish new SKU/category, XSS rejected in CMS & Journal, maker-checker publish, atomic rollback | `phase3-identity-cms.test.ts` + `extended-routes.test.ts` + `full-journey-e2e.test.ts` | Automated Pass |
| T12 | Health/readiness, 256KB body guard (413), parameterized SQL migrations, non-root containers & DR runbook | `facade-server.test.ts` + `db-and-audit.test.ts` + `full-journey-e2e.test.ts` | Automated Pass (Staging DR pending) |
| T13 | Immutable GST invoice, credit note over-refund guard, quotations/challans/settlements, deduped opt-out notifications | `phase5-fulfillment-finance.test.ts` + `extended-routes.test.ts` + `full-journey-e2e.test.ts` | Automated Pass |

## Design V3 Matrix (`V3-01`–`V3-06`)
| ID | Scenario | Automated Evidence | Status |
|---|---|---|---|
| V3-01 / V3-02 | Quick-add stepper, Returning Buyer "Buy Again" strip & variant switch preserving existing cart lines | `cart-store.test.ts` + `ProductTile.tsx` + `apps/storefront/src/app/page.tsx` | Automated Pass |
| V3-03 / V3-06 | WCAG 2.2 AA contrast checker, Product/Offer JSON-LD, keyboard pack gallery, 44px targets, reduced motion | `packages/ui/src/index.test.ts` + `products/[slug]/page.tsx` + `pnpm build` | Automated Pass (Device UAT pending) |
| V3-04 | Checkout-only automatic PIN verification | `apps/storefront/src/app/checkout/page.tsx` | Automated Pass |
| V3-05 | Verified branded tracking timeline with IST timestamps, split parcels & NDR updates | `apps/storefront/src/app/track/page.tsx` + `tracking-service.ts` | Automated Pass |

## Promotion & Coupon Matrix (`C01`–`C12`)
| ID | Scenario | Automated Evidence | Status |
|---|---|---|---|
| C01–C03 | With-image & text-only coupon studio with C03 focal-point/crop/contrast controls & accessible text terms | `OfferBanner.tsx` + `CouponStudioWorkspace.tsx` + `extended-routes.test.ts` | Automated Pass |
| C04–C09 | Schedule/expiry, private offer isolation, min spend/cap, final-use race, stacking & maker-checker publish | `commerce-core.test.ts` + `extended-routes.test.ts` + `full-journey-e2e.test.ts` | Automated Pass |
| C10–C12 | `FREESHIP` after PIN check, integer-paise line allocation for refunds, emergency pause & telemetry report | `discount-allocator.test.ts` + `cart-store.test.ts` + `CouponStudioWorkspace.tsx` | Automated Pass |
