# Logical ERD & Physical Schema Invariants

Source: V1.3 Section 16 & Annex 03.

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
    CUSTOMER ||--o{ ADDRESS : saves
    CUSTOMER ||--o{ CART : owns
    CUSTOMER ||--o{ ORDER : places

    PRODUCT ||--o{ VARIANT : has
    VARIANT ||--|| FOOD_PROFILE : extends
    VARIANT ||--o{ STOCK_BALANCE : tracked_at
    LOCATION ||--o{ STOCK_BALANCE : holds
    LOCATION ||--o{ LOT : stores

    CART ||--o{ CART_LINE : contains
    CART ||--o{ CHECKOUT_QUOTE : quotes
    COURIER_POLICY ||--o{ CHECKOUT_QUOTE : governs
    COURIER_SERVICE ||--o{ COURIER_POLICY : configured_by

    CHECKOUT_QUOTE ||--o{ PAYMENT_ATTEMPT : initiates
    ORDER ||--o{ ORDER_LINE : snapshots
    ORDER ||--o{ PAYMENT_ATTEMPT : settles
    ORDER ||--o{ INVOICE : issues
    INVOICE ||--o{ CREDIT_NOTE : adjusted_by

    ORDER ||--o{ PICK_TASK : allocated
    PICK_TASK ||--o{ PACK_TASK : packed_into
    PACK_TASK ||--o{ QC_EVENT : verified_by
    ORDER ||--o{ PARCEL : shipped_as
    PARCEL ||--o{ SHIPMENT_EVENT : tracks

    PROMOTION ||--o{ PROMOTION_CREATIVE : displays
    PROMOTION ||--o{ PROMOTION_RESERVATION : caps
    PAGE ||--o{ PAGE_VERSION : versions
    PAGE ||--|| PUBLISH_POINTER : points_to

    INBOX_EVENT {
        uuid id PK
        text provider
        text provider_event_key UK
        text state
        int attempt_count
        timestamptz received_at
    }
    OUTBOX_EVENT {
        uuid id PK
        text event_type
        text correlation_id
        text state
        timestamptz next_attempt_at
    }
    AUDIT_EVENT {
        uuid id PK
        text actor_id
        text actor_realm
        text action
        text resource_type
        text resource_id
        text trace_id
        timestamptz created_at
    }
```

## Critical Database Constraints
1. `verified_identity`: `UNIQUE (channel, normalized_value)` where `verified_at IS NOT NULL`.
2. `courier_service`: `UNIQUE (provider, provider_service_id)`.
3. `checkout_quote`: indexed on `(cart_id, expires_at)`; stores `cart_version`, `policy_version`, `eligible_courier_ids`, `subtotal_paise`, `discount_paise`, `shipping_paise`, `cod_fee_paise`, `tax_paise`, `total_paise`.
4. `payment_attempt`: `UNIQUE (idempotency_key)` and `UNIQUE (provider, provider_order_id)`.
5. `shipment_event`: `UNIQUE (parcel_id, provider_event_key)` indexed on `(parcel_id, occurred_at)`.
6. `invoice`: `UNIQUE (fiscal_year, series_code, sequence_number)`; immutable after `issued_at IS NOT NULL`.
7. `inbox_event`: `UNIQUE (provider, provider_event_key)` for durable webhook deduplication.
8. `audit_event`: append-only table; application DB role has `INSERT` and `SELECT` only (no `UPDATE`/`DELETE`).
