# Medusa v2 Native vs. DFF Custom Ownership Matrix

Source: V1.3 Section 15, 16 & Annex 03.  
**Rule:** Never recreate Medusa native tables or write directly to Medusa framework internals. Link DFF extension records via Medusa Module Links (`defineLink`) using validated native IDs.

| Domain | Medusa v2 Native Module | DFF Custom Extension Module / Adapter | Key Invariants |
|---|---|---|---|
| Catalogue & Variants | `product` (Product, Variant, Category, Collection, Option) | `food_profile` (ingredients, nutrition, allergens, origin, grade, shelf life, FSSAI verification date, HSN, net vs. gross weight) | Unique SKU/barcode; archive instead of delete; net and gross weight distinct |
| Pricing & Promotions | `pricing`, `promotion` (base rules & price lists) | `promotion_ext` (coupon visual creatives with/without image, placements, stacking groups, atomic usage reservation, IST/UTC schedule, audit) | Integer paise only; server-authoritative allocation; atomic final-use reservation |
| Inventory & Locations | `inventory`, `stock_location` (central warehouse + 6 retail stores) | `omnichannel` (FEFO lots, expiry exclusion, Logic ERP/Invexa external SKU/branch/lot mappings, reconciliation deltas) | Non-negative available-to-promise; transfer-out ≠ store receipt |
| Cart & Checkout | `cart` (cart, line items) | `checkout_quote` (versioned quote, address hash, policy version, eligible courier IDs, fee breakdown, TTL) | No PIN on cart; requote on cart/address/payment change or expiry |
| Payments & Finance | `payment` (payment collection, sessions) | `taxation` (Razorpay adapter, `payment_attempt`, `payment_event`, GST `invoice`, `credit_note`, `quotation`, `challan`, settlement reconciliation) | Server verification only; immutable issued invoices; unique provider IDs |
| Orders & Fulfillment | `order`, `fulfillment` | `fulfillment` (`courier_service`, `courier_policy`, `pick_task`, `pack_task`, `qc_event`, `parcel`, `shipment_event`, `manifest`, `return_case`) | Independent order/payment/fulfillment/parcel states; disabled couriers blocked |
| Customer & Staff Identity | `customer`, `user`, `auth` | `crm` & `packages/auth` (MSG91/email OTP challenges, verified identity linking, consent ledger, staff MFA/branch scopes) | Separate customer and staff realms; no unverified auto-merge |
| Content & Website Studio | None (custom) | `cms` (`page`, `page_version`, `block`, `publish_pointer`, navigation, redirect registry, R2 media refs) | Draft → review → approved → atomic publish; rollback via pointer; no raw scripts |
| Gifting & Loyalty (P1) | None (custom) | `gifting` (hamper rules, corporate quotes), `loyalty` (append-only earn/redeem/reverse ledger) | Append-only ledger; constrained hamper SKU/box rules |
| Events & Audit | Medusa Event Bus | `integration_hub` (`provider_config_ref`, `inbox_event`, `outbox_event`, `job_attempt`, `reconciliation_case`, `audit_event`) | Unique `(provider, event_key)`; append-only audit; bounded retry + DLQ |
