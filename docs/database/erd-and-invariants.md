# Logical ERD & Physical Schema Invariants

Source: V1.3 Section 16 & Annex 03.  
Executable PostgreSQL migrations:
- [`0001_dff_extensions_up.sql`](../../apps/commerce-api/migrations/0001_dff_extensions_up.sql) / [`down`](../../apps/commerce-api/migrations/0001_dff_extensions_down.sql)
- [`0002_dff_growth_and_docs_up.sql`](../../apps/commerce-api/migrations/0002_dff_growth_and_docs_up.sql) / [`down`](../../apps/commerce-api/migrations/0002_dff_growth_and_docs_down.sql)

## Standards
- **Primary Keys:** UUID (`uuid`) for DFF extension tables; Medusa native IDs stored as `text` with module links.
- **Currency:** `bigint` integer paise (non-negative where applicable).
- **Weights:** `numeric(12,3)` grams (`net_weight_g` distinct from `gross_weight_g`).
- **Timestamps:** `timestamptz` stored in UTC; displayed in IST (`Asia/Kolkata`).
- **Optimistic Concurrency:** `version bigint not null default 1` on mutable aggregates (`cart`, `courier_policy`, `parcel`, `page`).

## Logical Entity Relationship Diagram

```mermaid
erDiagram
    CUSTOMER ||--o{ VERIFIED_IDENTITY : has
    CUSTOMER ||--o{ CUSTOMER_CONSENT : configures
    CUSTOMER ||--o{ ADDRESS : saves
    CUSTOMER ||--o{ CART : owns
    CUSTOMER ||--o{ ORDER : places
    CUSTOMER ||--o{ LOYALTY_LEDGER : accrues
    CUSTOMER ||--o{ SUPPORT_TICKET : opens

    PRODUCT ||--o{ VARIANT : has
    PRODUCT ||--o{ PRODUCT_REVIEW : receives_verified
    VARIANT ||--|| FOOD_PROFILE : extends
    VARIANT ||--o{ STOCK_BALANCE : tracked_at
    LOCATION ||--o{ STOCK_BALANCE : holds
    LOCATION ||--o{ DELIVERY_CHALLAN : transfers

    CART ||--o{ CART_LINE : contains
    CART ||--o{ CHECKOUT_QUOTE : quotes
    COURIER_SERVICE ||--o{ CHECKOUT_QUOTE : governs

    CHECKOUT_QUOTE ||--o{ PAYMENT_ATTEMPT : initiates
    ORDER ||--o{ ORDER_LINE : snapshots
    ORDER ||--o{ PAYMENT_ATTEMPT : settles
    ORDER ||--o{ INVOICE : issues
    INVOICE ||--o{ CREDIT_NOTE : adjusted_by
    ORDER ||--o{ SETTLEMENT_RECORD : reconciles
    CORPORATE_LEAD ||--o{ QUOTATION : quoted_by

    ORDER ||--o{ PARCEL : shipped_as
    PARCEL ||--o{ SHIPMENT_EVENT : tracks
    ORDER ||--o{ RETURN_CASE : quarantines

    PAGE ||--o{ PAGE_VERSION : versions
    PAGE ||--|| PUBLISH_POINTER : points_to
    JOURNAL_ARTICLE }o--o{ PRODUCT : references

    AUDIT_EVENT {
        uuid id PK
        text actor_id
        text actor_realm
        text action
        text resource_type
        text resource_id
        jsonb before_json
        jsonb after_json
        text trace_id
        timestamptz created_at
    }
```

## Critical Database Constraints
1. `dff_verified_identity`: `UNIQUE (channel, normalized_value)` — prevents duplicate/unverified account merges (`T10`).
2. `dff_courier_service`: `UNIQUE (provider, provider_service_id)` — local allow/deny authority (`T05`).
3. `dff_checkout_quote`: indexed on `(cart_id, expires_at)`; persists `cart_version`, `policy_version`, `payment_preference`, `eligible_courier_ids`, and integer-paise breakdown.
4. `dff_payment_attempt`: `UNIQUE (idempotency_key)` and `UNIQUE (provider, provider_order_id)`.
5. `dff_invoice` & `dff_credit_note`: `UNIQUE (fiscal_year, series_code, sequence_number)`; invoices are immutable after issue; refunds bounded by invoiced grand total (`T13`).
6. `dff_quotation`, `dff_delivery_challan`, `dff_settlement_record`: unique document numbers/references; settlement mismatches flagged to `mismatch_exception`.
7. `dff_product_review`: `UNIQUE (product_slug, verified_order_id)` — strictly purchase-linked (`Sec 02`).
8. `dff_shipment_event`: `UNIQUE (parcel_id, provider_event_key)` indexed on `(parcel_id, occurred_at)`.
9. `dff_return_case`: defaults to `quarantined` (`auto_restock = false`) until explicit QC disposition (`T08`).
10. `dff_inbox_event` & `dff_outbox_event`: `UNIQUE (provider, provider_event_key)` and indexed `(state, next_attempt_at)` for bounded-backoff DLQ replay.
11. `dff_audit_event`: append-only table storing secret/PII-redacted `before_json` and `after_json`.
