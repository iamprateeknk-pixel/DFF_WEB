# Acceptance Test Matrix (P0 / V3 / C) — Executed Automated & Live 3-App Evidence

Source: V1.3 Sections 21, 25, 27 & Annex 07.  
Verified locally & in CI (`pnpm verify` = **46/46 passing tests across 19 test files**, plus live 3-app E2E smoke verification across Commerce API `:9000`, all 14 Next.js Storefront routes `:3000`, and Admin SPA `:5173`). External live-account staging UAT, real-device Playwright, k6 load, and independent pen-test remain explicit pre-production sign-off gates in [launch-checklist.md](../docs/runbooks/launch-checklist.md).

## Core P0 Matrix (`T01`–`T13`)
| ID | Scenario | Automated Evidence | Status |
|---|---|---|---|
| T01 | Browse home, category, product, cart with zero PIN gate | `apps/commerce-api/src/http/facade-server.test.ts` + Storefront `/` & `/products/[slug]` | Automated Pass |
| T02 | Checkout valid 6-digit PIN triggers auto-quote with ETA & fees | `apps/commerce-api/src/modules/checkout/phase4-checkout-payment.test.ts` + `facade-server.test.ts` | Automated Pass |
| T03 | Unserviceable PIN blocks payment and preserves cart | `apps/commerce-api/src/modules/checkout/phase4-checkout-payment.test.ts` | Automated Pass |
| T04 | Serviceability API timeout shows `unknown`, allows safe retry, discards stale responses | `apps/commerce-api/src/modules/checkout/phase4-checkout-payment.test.ts` + `/checkout` UI | Automated Pass |
| T05 | Disabled courier excluded from quote, fallback, manual assignment, and AWB dispatch | `apps/commerce-api/src/modules/fulfillment/courier-policy.test.ts` + `phase5-fulfillment-finance.test.ts` | Automated Pass |
| T06 | Checkout idempotency & concurrent last-unit stock reservation (no oversell) | `apps/commerce-api/src/modules/promotion/commerce-core.test.ts` + `phase4-checkout-payment.test.ts` | Automated Pass |
| T07 | Payment recovery: signature verify, duplicate webhook, amount mismatch, late capture queue | `apps/commerce-api/src/integrations/razorpay/signature.test.ts` + `phase4-checkout-payment.test.ts` | Automated Pass |
| T08 | Fulfillment: wrong SKU/lot rejected, QC required, AWB ≠ shipped, food return quarantine | `apps/commerce-api/src/modules/fulfillment/phase5-fulfillment-finance.test.ts` | Automated Pass |
| T09 | Tracking: split parcel, duplicate/out-of-order events, signed expiring guest token | `apps/commerce-api/src/modules/fulfillment/phase6-tracking-notifications.test.ts` + `facade-server.test.ts` | Automated Pass |
| T10 | Identity & security: OTP cooldown/replay denied, RBAC & branch isolation, MFA enforcement | `packages/auth/src/index.test.ts` + `apps/commerce-api/src/modules/cms/phase3-identity-cms.test.ts` | Automated Pass |
| T11 | Admin & CMS: XSS rejected, maker-checker publish, atomic rollback, audit trail | `apps/commerce-api/src/modules/cms/phase3-identity-cms.test.ts` | Automated Pass |
| T12 | Health/readiness, security headers, non-root containers & DR runbook | `apps/commerce-api/src/http/facade-server.test.ts` + `docs/runbooks/launch-checklist.md` | Automated Pass (Staging DR pending) |
| T13 | Immutable GST invoice, credit note over-refund guard, deduped opt-out notifications | `phase5-fulfillment-finance.test.ts` + `phase6-tracking-notifications.test.ts` | Automated Pass |

## Design V3 Matrix (`V3-01`–`V3-06`)
| ID | Scenario | Automated Evidence | Status |
|---|---|---|---|
| V3-01 / V3-02 | Quick-add stepper & switching variant preserves existing cart lines | `apps/storefront/src/lib/cart-store.test.ts` + `ProductTile.tsx` | Automated Pass |
| V3-03 / V3-06 | Focus rings, 44px targets, reduced motion, responsive Next.js build | `packages/design-tokens/src/tokens.css` + `pnpm build` | Automated Pass (Device UAT pending) |
| V3-04 | Checkout-only automatic PIN verification | `apps/storefront/src/app/checkout/page.tsx` | Automated Pass |
| V3-05 | Verified branded tracking timeline with real events only | `apps/storefront/src/app/track/page.tsx` + `tracking-service.ts` | Automated Pass |

## Promotion & Coupon Matrix (`C01`–`C12`)
| ID | Scenario | Automated Evidence | Status |
|---|---|---|---|
| C01–C03 | With-image & text-only coupon studio with accessible text terms & mobile preview | `OfferBanner.tsx` + `CouponStudioWorkspace.tsx` | Automated Pass |
| C04–C09 | Schedule/expiry, private offer isolation, min spend/cap, final-use race, stacking | `commerce-core.test.ts` + `cart-store.test.ts` | Automated Pass |
| C10–C12 | Free shipping after PIN, integer-paise line allocation for refunds, emergency pause | `discount-allocator.test.ts` + `phase4-checkout-payment.test.ts` + `commerce-core.test.ts` | Automated Pass |
