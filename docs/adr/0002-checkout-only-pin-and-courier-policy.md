# ADR-0002: Checkout-Only PIN Verification & Local Courier Policy Authority

- **Status:** Accepted (P0 Mandatory — D04, D05)
- **Date:** 2026-12-15

## Context
Many Indian e-commerce stores gate browsing or product pages behind a PIN code modal, which creates friction and hurts discovery. Additionally, aggregator accounts (Shiprocket) do not guarantee a write API for global courier toggles, meaning disabled couriers could leak into quotes or dispatch if DFF relies solely on remote aggregator settings.

## Decision
1. **Checkout-Only Automatic PIN Verification:**
   - Never prompt for or require a PIN code on `/`, `/collections/:slug`, `/search`, `/products/:slug`, or `/cart`.
   - At `/checkout`, when a valid 6-digit Indian PIN code (`^[1-9][0-9]{5}$`) and cart context are present, debounce and automatically call `POST /v1/checkout/quote`. No separate "Check" button.
   - Discard stale in-flight quote responses when the address or cart changes.
   - Represent three distinct states: `serviceable`, `unserviceable`, and `unknown` (API timeout/outage). Both `unserviceable` and `unknown` block payment while preserving the cart.
2. **Local DFF Courier Policy Enforcement:**
   - Sync account-visible Shiprocket courier/service IDs into DFF's local `courier_service` and `courier_policy` tables.
   - Apply hard filters locally: `enabled = true`, origin/destination PIN & state rules, weight/zone bounds, COD eligibility, and max freight cap.
   - Disabled couriers are excluded from checkout quotes, fallback selection, manual override, and AWB dispatch. Existing AWBs are never silently mutated when a courier is disabled.
3. **Short-Lived Versioned Quotes:**
   - Quotes persist `cart_id`, `cart_version`, `policy_version`, eligible `courier_service_ids`, and `expires_at`.
   - Revalidate quote, stock, and policy before payment attempt creation and again before dispatch AWB assignment.

## Consequences
- Guarantees zero silent policy bypasses even if Shiprocket global settings drift.
- Directly satisfies acceptance tests `T01`–`T05` and `V3-04`.
