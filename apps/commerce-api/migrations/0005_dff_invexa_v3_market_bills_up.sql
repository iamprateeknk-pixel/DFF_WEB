-- =============================================================================
-- DFFCommerce OS — Migration 0005: Invexa One Guide v3 Market Bills & B2B POs (UP)
-- Source: Website_to_Invexa_One_Billing_Developer_Guide_v3.pdf
-- Adds:
--   - Amazon & Flipkart self-numbered invoice fields (channel_invoice_number/date)
--   - Flipkart channel_self_ship flag (DFF delivers -> FLK/ series)
--   - Blinkit/Zepto B2B Purchase Order buyer company name & GSTIN persistence
--   - Optional Amazon/Flipkart marketplace credit note number & date on returns
-- =============================================================================

ALTER TABLE dff_invexa_parcel_billing
  ADD COLUMN IF NOT EXISTS channel_invoice_number TEXT,
  ADD COLUMN IF NOT EXISTS channel_invoice_date DATE,
  ADD COLUMN IF NOT EXISTS channel_self_ship BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS buyer_name TEXT,
  ADD COLUMN IF NOT EXISTS buyer_gstin TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_dff_invexa_market_invoice_uniq
  ON dff_invexa_parcel_billing (channel, UPPER(channel_invoice_number))
  WHERE channel_invoice_number IS NOT NULL AND billing_status = 'billed';

ALTER TABLE dff_invexa_return_billing
  ADD COLUMN IF NOT EXISTS channel_credit_note_number TEXT,
  ADD COLUMN IF NOT EXISTS channel_credit_note_date DATE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_dff_invexa_market_cn_uniq
  ON dff_invexa_return_billing (UPPER(channel_credit_note_number))
  WHERE channel_credit_note_number IS NOT NULL AND status = 'credited';
