# Acceptance Test Matrix (P0 / V3 / C)

Source: V1.3 Sections 21, 25, 27 & Annex 07.  
Evidence for each case must record: `ID`, `build SHA`, `environment`, `fixture`, `steps`, `expected/actual`, `pass/fail`, `trace link`, `reviewer`, and `date`.

## Core P0 Matrix (`T01`–`T13`)
| ID | Scenario | Target Phase | Status |
|---|---|---|---|
| T01 | Browse home, category, product, cart with zero PIN gate or serviceability call | Phase 4 | Planned |
| T02 | Checkout valid 6-digit PIN triggers auto-quote with ETA & fees | Phase 4 | Planned |
| T03 | Unserviceable PIN blocks payment and preserves cart | Phase 4 | Planned |
| T04 | Serviceability API timeout shows `unknown`, allows safe retry, discards stale responses | Phase 4 | Planned |
| T05 | Disabled courier excluded from quote, fallback, manual assignment, and AWB dispatch | Phase 4/5 | Planned |
| T06 | Checkout idempotency & concurrent last-unit stock reservation (no oversell) | Phase 2/4 | Planned |
| T07 | Payment recovery: decline, browser close, duplicate webhook, late capture, amount mismatch | Phase 4 | Planned |
| T08 | Fulfillment: wrong SKU/lot rejected, QC required, AWB ≠ shipped until handover | Phase 5 | Planned |
| T09 | Tracking: split parcel, duplicate/out-of-order events, NDR/RTO, unauthorized access denied | Phase 6 | Planned |
| T10 | Identity & security: OTP reuse denied, cross-customer/branch denied, staff revocation, audit | Phase 3 | Planned |
| T11 | Admin & CMS: create SKU/category, edit homepage, preview, approve, publish, rollback | Phase 3 | Planned |
| T12 | Performance & recovery: load, slow mobile, search down, worker crash, backup restore | Phase 8 | Planned |
| T13 | Finance & notifications: refund/credit note/settlement reconcile, deduped consent-aware alerts | Phase 5/6 | Planned |

## Design V3 Matrix (`V3-01`–`V3-06`)
| ID | Scenario | Target Phase | Status |
|---|---|---|---|
| V3-01 | Browse, quick-add stepper, and returning buyer reorder | Phase 1/2 | Planned |
| V3-02 | Switching variant on product tile preserves existing cart lines | Phase 1/2 | Planned |
| V3-03 | Accessibility: WCAG 2.2 AA contrast, keyboard nav, screen reader, reduced motion, 200% zoom | Phase 1/8 | Planned |
| V3-04 | Checkout-only PIN verification across mobile and desktop | Phase 4 | Planned |
| V3-05 | Verified branded tracking timeline with real events only | Phase 6 | Planned |
| V3-06 | Visual regression (320/390/768/1024/1440px) & Core Web Vitals budget | Phase 1/8 | Planned |

## Promotion & Coupon Matrix (`C01`–`C12`)
| ID | Scenario | Target Phase | Status |
|---|---|---|---|
| C01–C03 | Offer with image, text-only offer, mobile crop & contrast validation | Phase 3 | Planned |
| C04–C06 | Schedule/expiry (IST/UTC), private offer visibility isolation, min spend & discount cap | Phase 2/3 | Planned |
| C07–C09 | Concurrent final-use race, stacking priority rules, cart mutation recalculation | Phase 2 | Planned |
| C10–C12 | Free shipping after PIN quote, payment retry/refund allocation, emergency disable & rollback | Phase 4/8 | Planned |
