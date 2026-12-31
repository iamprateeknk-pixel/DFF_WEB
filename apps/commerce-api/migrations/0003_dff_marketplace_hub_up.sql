-- =============================================================================
-- DFFCommerce OS — Migration 0003: Omnichannel Marketplaces & Quick-Commerce Hub (UP)
-- Covers Amazon India, Flipkart, Meesho, Blinkit, Swiggy Instamart, Zepto, JioMart
-- =============================================================================

-- 1. Connected Marketplace & Quick-Commerce Channels
CREATE TABLE IF NOT EXISTS dff_marketplace_channel (
  channel_code TEXT PRIMARY KEY CHECK (
    channel_code IN ('amazon_in', 'flipkart', 'meesho', 'blinkit', 'swiggy_instamart', 'zepto', 'jiomart')
  ),
  display_name TEXT NOT NULL,
  operating_model TEXT NOT NULL CHECK (operating_model IN ('b2c_marketplace', 'qcom_b2b_po')),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  mode TEXT NOT NULL DEFAULT 'sandbox' CHECK (mode IN ('sandbox', 'live', 'disabled')),
  seller_or_vendor_id TEXT,
  default_location_id TEXT NOT NULL DEFAULT 'loc_jaipur_hq',
  allocation_pct INTEGER NOT NULL DEFAULT 100 CHECK (allocation_pct >= 0 AND allocation_pct <= 100),
  safety_buffer_units INTEGER NOT NULL DEFAULT 2 CHECK (safety_buffer_units >= 0),
  min_shelf_life_pct INTEGER NOT NULL DEFAULT 50 CHECK (min_shelf_life_pct >= 0 AND min_shelf_life_pct <= 100),
  commission_bps INTEGER NOT NULL DEFAULT 0 CHECK (commission_bps >= 0 AND commission_bps <= 5000),
  tcs_bps INTEGER NOT NULL DEFAULT 50 CHECK (tcs_bps >= 0 AND tcs_bps <= 1000),
  tds_bps INTEGER NOT NULL DEFAULT 10 CHECK (tds_bps >= 0 AND tds_bps <= 1000),
  auto_stock_sync BOOLEAN NOT NULL DEFAULT TRUE,
  auto_invoice_on_pack BOOLEAN NOT NULL DEFAULT FALSE,
  masked_credential TEXT NOT NULL DEFAULT 'unconfigured',
  last_synced_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Master SKU <-> Channel Listing Mappings (ASIN, FSN, Meesho ID, Blinkit/Zepto/Instamart EAN)
CREATE TABLE IF NOT EXISTS dff_marketplace_listing (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_code TEXT NOT NULL REFERENCES dff_marketplace_channel(channel_code) ON DELETE CASCADE,
  variant_id TEXT NOT NULL,
  internal_sku TEXT NOT NULL,
  external_listing_id TEXT NOT NULL,
  external_sku TEXT NOT NULL,
  ean_barcode TEXT,
  channel_mrp_paise BIGINT NOT NULL CHECK (channel_mrp_paise > 0),
  channel_price_paise BIGINT NOT NULL CHECK (channel_price_paise > 0 AND channel_price_paise <= channel_mrp_paise),
  buffer_override_units INTEGER NOT NULL DEFAULT 0 CHECK (buffer_override_units >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_pushed_qty INTEGER NOT NULL DEFAULT 0 CHECK (last_pushed_qty >= 0),
  sync_status TEXT NOT NULL DEFAULT 'pending' CHECK (sync_status IN ('synced', 'pending', 'error', 'paused')),
  last_pushed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (channel_code, variant_id),
  UNIQUE (channel_code, external_listing_id)
);
CREATE INDEX IF NOT EXISTS idx_dff_mp_listing_sku ON dff_marketplace_listing (internal_sku, channel_code);

-- 3. Unified B2C Marketplace Orders & Quick-Commerce B2B Purchase Orders
CREATE TABLE IF NOT EXISTS dff_marketplace_order (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_code TEXT NOT NULL REFERENCES dff_marketplace_channel(channel_code),
  order_type TEXT NOT NULL CHECK (order_type IN ('b2c_order', 'b2b_po')),
  external_order_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN ('new', 'acknowledged', 'stock_reserved', 'packed', 'invoiced', 'dispatched', 'delivered_grn', 'rto_returned', 'cancelled')
  ),
  buyer_name TEXT NOT NULL,
  buyer_gstin TEXT,
  buyer_state_code TEXT NOT NULL DEFAULT '08',
  dark_store_or_city TEXT NOT NULL,
  fulfillment_location_id TEXT NOT NULL DEFAULT 'loc_jaipur_hq',
  sla_dispatch_by TIMESTAMPTZ NOT NULL,
  appointment_slot TEXT,
  asn_number TEXT,
  awb_number TEXT,
  courier_name TEXT,
  items_json JSONB NOT NULL,
  gross_amount_paise BIGINT NOT NULL CHECK (gross_amount_paise >= 0),
  tax_paise BIGINT NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  commission_paise BIGINT NOT NULL DEFAULT 0 CHECK (commission_paise >= 0),
  shipping_fee_paise BIGINT NOT NULL DEFAULT 0 CHECK (shipping_fee_paise >= 0),
  tcs_paise BIGINT NOT NULL DEFAULT 0 CHECK (tcs_paise >= 0),
  tds_paise BIGINT NOT NULL DEFAULT 0 CHECK (tds_paise >= 0),
  expected_net_payout_paise BIGINT NOT NULL DEFAULT 0,
  invoice_id TEXT,
  invoice_number TEXT,
  challan_number TEXT,
  grn_received_qty INTEGER,
  shortage_credit_note_number TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (channel_code, external_order_id)
);
CREATE INDEX IF NOT EXISTS idx_dff_mp_order_channel_status ON dff_marketplace_order (channel_code, status);

-- 4. Multi-Channel Stock Push Audit Log
CREATE TABLE IF NOT EXISTS dff_marketplace_stock_sync_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_code TEXT NOT NULL REFERENCES dff_marketplace_channel(channel_code),
  internal_sku TEXT NOT NULL,
  external_listing_id TEXT NOT NULL,
  trigger_reason TEXT NOT NULL,
  master_atp_qty INTEGER NOT NULL CHECK (master_atp_qty >= 0),
  safety_buffer_qty INTEGER NOT NULL CHECK (safety_buffer_qty >= 0),
  allocation_pct INTEGER NOT NULL CHECK (allocation_pct >= 0 AND allocation_pct <= 100),
  pushed_qty INTEGER NOT NULL CHECK (pushed_qty >= 0),
  mode TEXT NOT NULL CHECK (mode IN ('sandbox', 'live')),
  status TEXT NOT NULL CHECK (status IN ('synced', 'failed')),
  error_message TEXT,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_dff_mp_stock_log_time ON dff_marketplace_stock_sync_log (synced_at DESC);

-- 5. Marketplace Payouts & Bank UTR Reconciliation
CREATE TABLE IF NOT EXISTS dff_marketplace_settlement (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_code TEXT NOT NULL REFERENCES dff_marketplace_channel(channel_code),
  settlement_batch_id TEXT NOT NULL,
  external_order_id TEXT NOT NULL,
  gross_amount_paise BIGINT NOT NULL CHECK (gross_amount_paise >= 0),
  commission_paise BIGINT NOT NULL DEFAULT 0,
  shipping_fee_paise BIGINT NOT NULL DEFAULT 0,
  tcs_paise BIGINT NOT NULL DEFAULT 0,
  tds_paise BIGINT NOT NULL DEFAULT 0,
  return_deduction_paise BIGINT NOT NULL DEFAULT 0,
  expected_net_paise BIGINT NOT NULL,
  settled_net_paise BIGINT NOT NULL,
  variance_paise BIGINT NOT NULL,
  bank_utr TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('matched', 'mismatch_exception', 'pending_payout')),
  reconciled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (channel_code, settlement_batch_id, external_order_id)
);

-- 6. Marketplace Returns, RTO & Food Quarantine Linkage
CREATE TABLE IF NOT EXISTS dff_marketplace_return (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_code TEXT NOT NULL REFERENCES dff_marketplace_channel(channel_code),
  marketplace_order_id UUID NOT NULL REFERENCES dff_marketplace_order(id),
  external_order_id TEXT NOT NULL,
  internal_sku TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  return_type TEXT NOT NULL CHECK (return_type IN ('customer_return', 'rto', 'qcom_short_grn', 'qcom_damaged')),
  warehouse_quarantine_id TEXT NOT NULL,
  auto_restocked BOOLEAN NOT NULL DEFAULT FALSE CHECK (auto_restocked = FALSE),
  claim_ref TEXT,
  claim_status TEXT NOT NULL DEFAULT 'none' CHECK (claim_status IN ('none', 'filed', 'approved', 'rejected')),
  credit_note_number TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
