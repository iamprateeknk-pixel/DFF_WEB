-- =============================================================================
-- DFFCommerce OS — Migration 0001: DFF Extension Schema (DOWN / Rollback)
-- =============================================================================

DROP TABLE IF EXISTS dff_audit_event;
DROP TABLE IF EXISTS dff_outbox_event;
DROP TABLE IF EXISTS dff_inbox_event;
DROP TABLE IF EXISTS dff_loyalty_ledger;
DROP TABLE IF EXISTS dff_cms_publish_pointer;
DROP TABLE IF EXISTS dff_cms_page_version;
DROP TABLE IF EXISTS dff_return_case;
DROP TABLE IF EXISTS dff_shipment_event;
DROP TABLE IF EXISTS dff_parcel;
DROP TABLE IF EXISTS dff_credit_note;
DROP TABLE IF EXISTS dff_invoice;
DROP TABLE IF EXISTS dff_payment_attempt;
DROP TABLE IF EXISTS dff_checkout_quote;
DROP TABLE IF EXISTS dff_courier_service;
DROP TABLE IF EXISTS dff_food_profile;
DROP TABLE IF EXISTS dff_customer_consent;
DROP TABLE IF EXISTS dff_verified_identity;
