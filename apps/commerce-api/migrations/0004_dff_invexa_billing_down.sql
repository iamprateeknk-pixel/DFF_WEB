-- =============================================================================
-- DFFCommerce OS — Migration 0004: Invexa One Billing & External Document Sync (DOWN)
-- =============================================================================

DROP TABLE IF EXISTS dff_invexa_return_billing;
DROP TABLE IF EXISTS dff_invexa_parcel_billing;

ALTER TABLE IF EXISTS dff_credit_note
  DROP COLUMN IF EXISTS refund_paise,
  DROP COLUMN IF EXISTS external_url,
  DROP COLUMN IF EXISTS external_number,
  DROP COLUMN IF EXISTS issued_by;

ALTER TABLE IF EXISTS dff_invoice
  DROP COLUMN IF EXISTS channel_order_id,
  DROP COLUMN IF EXISTS channel,
  DROP COLUMN IF EXISTS external_url,
  DROP COLUMN IF EXISTS external_number,
  DROP COLUMN IF EXISTS issued_by;
