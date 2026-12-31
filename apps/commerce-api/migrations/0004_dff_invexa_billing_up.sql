-- =============================================================================
-- DFFCommerce OS — Migration 0004: Invexa One Billing & External Document Sync (UP)
-- Source: Website_to_Invexa_One_Billing_Developer_Guide_v2.pdf (Sections 3, 5, 6, 8)
-- =============================================================================

-- 1. Extend dff_invoice & dff_credit_note for Invexa-issued external numbers & URLs (Section 3)
ALTER TABLE dff_invoice
  ADD COLUMN IF NOT EXISTS issued_by TEXT NOT NULL DEFAULT 'website' CHECK (issued_by IN ('website', 'invexa')),
  ADD COLUMN IF NOT EXISTS external_number TEXT,
  ADD COLUMN IF NOT EXISTS external_url TEXT,
  ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'website',
  ADD COLUMN IF NOT EXISTS channel_order_id TEXT;

ALTER TABLE dff_credit_note
  ADD COLUMN IF NOT EXISTS issued_by TEXT NOT NULL DEFAULT 'website' CHECK (issued_by IN ('website', 'invexa')),
  ADD COLUMN IF NOT EXISTS external_number TEXT,
  ADD COLUMN IF NOT EXISTS external_url TEXT,
  ADD COLUMN IF NOT EXISTS refund_paise BIGINT;

-- 2. Parcel-Level Invexa One Billing State Machine (Section 5 & Section 8)
CREATE TABLE IF NOT EXISTS dff_invexa_parcel_billing (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL,
  parcel_id TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'website',
  channel_order_id TEXT,
  issued_by TEXT NOT NULL DEFAULT 'invexa' CHECK (issued_by IN ('invexa', 'website')),
  billing_status TEXT NOT NULL DEFAULT 'not_billed' CHECK (
    billing_status IN ('not_billed', 'billing', 'billed', 'needs_attention')
  ),
  external_number TEXT,
  invoice_date DATE,
  external_url TEXT,
  taxable_paise BIGINT NOT NULL DEFAULT 0,
  cgst_paise BIGINT NOT NULL DEFAULT 0,
  sgst_paise BIGINT NOT NULL DEFAULT 0,
  igst_paise BIGINT NOT NULL DEFAULT 0,
  total_paise BIGINT NOT NULL DEFAULT 0,
  points_used INTEGER NOT NULL DEFAULT 0,
  points_value_paise BIGINT NOT NULL DEFAULT 0,
  to_pay_paise BIGINT NOT NULL DEFAULT 0,
  hold_for TEXT[] NOT NULL DEFAULT '{}',
  locked_after_billing BOOLEAN NOT NULL DEFAULT FALSE,
  delivered BOOLEAN NOT NULL DEFAULT FALSE,
  undelivered BOOLEAN NOT NULL DEFAULT FALSE,
  last_error_code TEXT,
  last_error_message TEXT,
  last_field_errors_json JSONB NOT NULL DEFAULT '[]',
  retry_count INTEGER NOT NULL DEFAULT 0,
  next_retry_at TIMESTAMPTZ,
  dead_lettered BOOLEAN NOT NULL DEFAULT FALSE,
  last_payload_json JSONB,
  bills_json JSONB NOT NULL DEFAULT '[]',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (order_id, parcel_id)
);
CREATE INDEX IF NOT EXISTS idx_dff_invexa_parcel_status ON dff_invexa_parcel_billing (billing_status, channel);
CREATE INDEX IF NOT EXISTS idx_dff_invexa_channel_order ON dff_invexa_parcel_billing (channel, channel_order_id) WHERE channel_order_id IS NOT NULL;

-- 3. Return-Level Invexa One Credit Note State (Section 6 & Section 8)
CREATE TABLE IF NOT EXISTS dff_invexa_return_billing (
  return_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  parcel_id TEXT NOT NULL,
  issued_by TEXT NOT NULL DEFAULT 'invexa' CHECK (issued_by IN ('invexa', 'website')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'credited', 'needs_attention')),
  credit_note_number TEXT,
  credit_note_date DATE,
  invoice_number TEXT,
  external_url TEXT,
  taxable_paise BIGINT NOT NULL DEFAULT 0,
  cgst_paise BIGINT NOT NULL DEFAULT 0,
  sgst_paise BIGINT NOT NULL DEFAULT 0,
  igst_paise BIGINT NOT NULL DEFAULT 0,
  total_paise BIGINT NOT NULL DEFAULT 0,
  points_returned INTEGER NOT NULL DEFAULT 0,
  points_taken_back INTEGER NOT NULL DEFAULT 0,
  points_balance INTEGER NOT NULL DEFAULT 0,
  refund_paise BIGINT NOT NULL DEFAULT 0,
  refund_method TEXT NOT NULL,
  refund_reference TEXT,
  error_code TEXT,
  error_message TEXT,
  last_payload_json JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
