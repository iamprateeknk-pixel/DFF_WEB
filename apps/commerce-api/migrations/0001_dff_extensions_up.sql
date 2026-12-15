-- =============================================================================
-- DFFCommerce OS — Migration 0001: DFF Extension Schema (UP)
-- Source: V1.3 Section 16 & Annex 03
-- Rules:
--   * Native Medusa v2 tables are NOT recreated here; linked via validated text IDs.
--   * Currency in integer paise (BIGINT >= 0).
--   * Weights in grams NUMERIC(12,3), net_weight_g distinct from gross_weight_g.
--   * All timestamps UTC TIMESTAMPTZ.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Identity & Consent
CREATE TABLE IF NOT EXISTS dff_verified_identity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('mobile', 'email')),
  normalized_value TEXT NOT NULL,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (channel, normalized_value)
);

CREATE TABLE IF NOT EXISTS dff_customer_consent (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'sms', 'email')),
  marketing_opted_in BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (customer_id, channel)
);

-- 2. Catalogue Food Profile Extension
CREATE TABLE IF NOT EXISTS dff_food_profile (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  medusa_product_id TEXT NOT NULL UNIQUE,
  hsn_code TEXT NOT NULL,
  gst_rate_bps INTEGER NOT NULL CHECK (gst_rate_bps >= 0 AND gst_rate_bps <= 2800),
  net_weight_g NUMERIC(12,3) NOT NULL CHECK (net_weight_g > 0),
  gross_weight_g NUMERIC(12,3) NOT NULL CHECK (gross_weight_g >= net_weight_g),
  ingredients TEXT NOT NULL,
  allergens TEXT NOT NULL,
  storage_instructions TEXT NOT NULL,
  shelf_life TEXT NOT NULL,
  origin TEXT NOT NULL,
  grade TEXT NOT NULL,
  fssai_verified_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Local Courier Policy & Checkout Quotes
CREATE TABLE IF NOT EXISTS dff_courier_service (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL DEFAULT 'shiprocket',
  provider_service_id TEXT NOT NULL,
  service_name TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  priority INTEGER NOT NULL DEFAULT 100 CHECK (priority >= 1 AND priority <= 1000),
  cod_allowed BOOLEAN NOT NULL DEFAULT FALSE,
  max_weight_g INTEGER CHECK (max_weight_g IS NULL OR max_weight_g > 0),
  max_freight_paise BIGINT CHECK (max_freight_paise IS NULL OR max_freight_paise >= 0),
  excluded_states TEXT[] NOT NULL DEFAULT '{}',
  excluded_pins TEXT[] NOT NULL DEFAULT '{}',
  version BIGINT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, provider_service_id)
);

CREATE TABLE IF NOT EXISTS dff_checkout_quote (
  quote_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id TEXT NOT NULL,
  cart_version BIGINT NOT NULL,
  address_hash TEXT NOT NULL,
  delivery_pin CHAR(6) NOT NULL,
  payment_preference TEXT NOT NULL CHECK (payment_preference IN ('prepaid', 'cod')),
  status TEXT NOT NULL CHECK (status IN ('serviceable', 'unserviceable', 'unknown')),
  policy_version BIGINT NOT NULL,
  eligible_courier_ids TEXT[] NOT NULL DEFAULT '{}',
  subtotal_paise BIGINT NOT NULL CHECK (subtotal_paise >= 0),
  discount_paise BIGINT NOT NULL CHECK (discount_paise >= 0),
  shipping_paise BIGINT NOT NULL CHECK (shipping_paise >= 0),
  cod_fee_paise BIGINT NOT NULL CHECK (cod_fee_paise >= 0),
  tax_paise BIGINT NOT NULL CHECK (tax_paise >= 0),
  total_paise BIGINT NOT NULL CHECK (total_paise >= 0),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_dff_checkout_quote_cart_exp ON dff_checkout_quote (cart_id, expires_at);

-- 4. Payments & Immutable GST Financial Documents
CREATE TABLE IF NOT EXISTS dff_payment_attempt (
  attempt_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT NOT NULL UNIQUE,
  quote_id UUID NOT NULL REFERENCES dff_checkout_quote (quote_id),
  cart_id TEXT NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('prepaid', 'cod')),
  payment_status TEXT NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  provider TEXT NOT NULL DEFAULT 'razorpay',
  provider_order_id TEXT,
  provider_payment_id TEXT,
  order_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, provider_order_id)
);

CREATE TABLE IF NOT EXISTS dff_invoice (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL,
  fiscal_year TEXT NOT NULL,
  series_code TEXT NOT NULL DEFAULT 'INV',
  sequence_number INTEGER NOT NULL,
  invoice_number TEXT NOT NULL UNIQUE,
  grand_total_paise BIGINT NOT NULL CHECK (grand_total_paise >= 0),
  snapshot_json JSONB NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (fiscal_year, series_code, sequence_number)
);

CREATE TABLE IF NOT EXISTS dff_credit_note (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES dff_invoice (id),
  credit_note_number TEXT NOT NULL UNIQUE,
  refund_amount_paise BIGINT NOT NULL CHECK (refund_amount_paise > 0),
  reason TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Fulfillment, Parcels, Tracking & Food Return Quarantine
CREATE TABLE IF NOT EXISTS dff_parcel (
  parcel_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL,
  courier_service_id TEXT NOT NULL,
  awb_number TEXT NOT NULL UNIQUE,
  current_status TEXT NOT NULL,
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  version BIGINT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dff_shipment_event (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parcel_id UUID NOT NULL REFERENCES dff_parcel (parcel_id),
  provider_event_key TEXT NOT NULL,
  normalized_status TEXT NOT NULL,
  description TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (parcel_id, provider_event_key)
);
CREATE INDEX IF NOT EXISTS idx_dff_shipment_event_parcel_time ON dff_shipment_event (parcel_id, occurred_at);

CREATE TABLE IF NOT EXISTS dff_return_case (
  return_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'quarantined' CHECK (status IN ('quarantined', 'qc_rejected_disposed', 'qc_approved_restock')),
  qc_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Website Studio CMS & Promotion Creatives
CREATE TABLE IF NOT EXISTS dff_cms_page_version (
  version_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  page_slug TEXT NOT NULL,
  version_number INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'approved', 'published')),
  blocks_json JSONB NOT NULL,
  created_by TEXT NOT NULL,
  approved_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (page_slug, version_number)
);

CREATE TABLE IF NOT EXISTS dff_cms_publish_pointer (
  page_slug TEXT PRIMARY KEY,
  version_id UUID NOT NULL REFERENCES dff_cms_page_version (version_id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Loyalty Ledger, Durable Inbox/Outbox & Append-Only Audit
CREATE TABLE IF NOT EXISTS dff_loyalty_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('earn', 'redeem', 'reverse', 'expire')),
  delta_points INTEGER NOT NULL,
  reference_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_dff_loyalty_customer ON dff_loyalty_ledger (customer_id, created_at);

CREATE TABLE IF NOT EXISTS dff_inbox_event (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  provider_event_key TEXT NOT NULL,
  payload_ref JSONB NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'processed', 'dead_letter')),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, provider_event_key)
);

CREATE TABLE IF NOT EXISTS dff_outbox_event (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'dispatched', 'dead_letter')),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_dff_outbox_pending ON dff_outbox_event (state, next_attempt_at);

CREATE TABLE IF NOT EXISTS dff_audit_event (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id TEXT NOT NULL,
  actor_realm TEXT NOT NULL CHECK (actor_realm IN ('staff', 'customer', 'system')),
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  reason TEXT,
  trace_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_dff_audit_resource ON dff_audit_event (resource_type, resource_id, created_at);
