# ADR-0003: Payment Safety, Integer Paise & Immutable Financial Snapshots

- **Status:** Accepted (P0 Mandatory — D06)
- **Date:** 2026-12-15

## Context
Floating-point currency math causes rounding drift across GST calculations, coupon allocations, and partial refunds. Browser callbacks from payment gateways can be forged, dropped, or duplicated under unstable mobile networks.

## Decision
1. **Integer Paise Everywhere:** All monetary values (MRP, selling price, discounts, shipping, COD fee, GST tax components, refunds) are stored as `bigint` integer paise in PostgreSQL and non-negative safe integers in APIs.
2. **Server-Authoritative Verification:**
   - Razorpay orders are created server-side for the exact validated quote total.
   - Browser success callbacks are never trusted as payment authority. `POST /v1/payments/verify` validates the HMAC signature using the server-held `razorpay_order_id` and confirms capture status, amount, and currency against Razorpay.
   - Signed webhooks land in a durable `inbox_event` table (keyed by unique `(provider, provider_event_id)`) and reconcile asynchronously.
   - Late captures after reservation expiry enter an explicit recovery/refund exception queue — never silent fulfillment or silent loss.
3. **Independent State Machines:** Maintain separate state machines for `order`, `payment`, `fulfillment`, and `parcel`. Never infer order or shipped status solely from AWB creation.
4. **Immutable Financial Documents:** GST invoices, credit notes, quotations, and delivery challans snapshot prices, HSN codes, tax rates, and customer/company legal details at issue time. Issued invoices are immutable; adjustments occur via credit notes.

## Consequences
- Eliminates floating-point reconciliation drift and duplicate charges/refunds.
- Satisfies acceptance tests `T06`, `T07`, `T13`, and `C11`.
