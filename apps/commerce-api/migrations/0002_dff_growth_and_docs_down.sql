-- =============================================================================
-- DFFCommerce OS — Migration 0002: Financial Docs, Growth, Reviews & Audit Diffs (DOWN)
-- =============================================================================

DROP TABLE IF EXISTS dff_redirect_rule;
DROP TABLE IF EXISTS dff_journal_article;
DROP TABLE IF EXISTS dff_corporate_lead;
DROP TABLE IF EXISTS dff_support_ticket;
DROP TABLE IF EXISTS dff_product_review;
DROP TABLE IF EXISTS dff_settlement_record;
DROP TABLE IF EXISTS dff_delivery_challan;
DROP TABLE IF EXISTS dff_quotation;

ALTER TABLE IF EXISTS dff_audit_event
  DROP COLUMN IF EXISTS after_json,
  DROP COLUMN IF EXISTS before_json;
