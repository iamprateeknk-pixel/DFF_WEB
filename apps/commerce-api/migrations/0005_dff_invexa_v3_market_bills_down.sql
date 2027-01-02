-- =============================================================================
-- DFFCommerce OS — Migration 0005: Invexa One Guide v3 Market Bills & B2B POs (DOWN)
-- =============================================================================

DROP INDEX IF EXISTS idx_dff_invexa_market_cn_uniq;
ALTER TABLE dff_invexa_return_billing
  DROP COLUMN IF EXISTS channel_credit_note_date,
  DROP COLUMN IF EXISTS channel_credit_note_number;

DROP INDEX IF EXISTS idx_dff_invexa_market_invoice_uniq;
ALTER TABLE dff_invexa_parcel_billing
  DROP COLUMN IF EXISTS buyer_gstin,
  DROP COLUMN IF EXISTS buyer_name,
  DROP COLUMN IF EXISTS channel_self_ship,
  DROP COLUMN IF EXISTS channel_invoice_date,
  DROP COLUMN IF EXISTS channel_invoice_number;
