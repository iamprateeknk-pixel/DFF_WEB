-- =============================================================================
-- DFFCommerce OS — Migration 0002: Financial Docs, Growth, Reviews & Audit Diffs (UP)
-- Source: V1.3 Sections 02, 05, 08, 11, 14, 16, 19 & Annex 03
-- =============================================================================

-- 1. Extend Append-Only Audit Events with Redacted Before/After Snapshots (Sec 19)
ALTER TABLE dff_audit_event
  ADD COLUMN IF NOT EXISTS before_json JSONB,
  ADD COLUMN IF NOT EXISTS after_json JSONB;

-- 2. Corporate & Manual Quotations, Delivery Challans, and Gateway/COD Settlements (Sec 08 & 16)
CREATE TABLE IF NOT EXISTS dff_quotation (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_number TEXT NOT NULL UNIQUE,
  customer_or_company TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  status TEXT NOT NULL CHECK (status IN ('draft', 'approved', 'converted', 'expired')),
  total_paise BIGINT NOT NULL CHECK (total_paise >= 0),
  valid_until TIMESTAMPTZ NOT NULL,
  lines_json JSONB NOT NULL,
  converted_order_id TEXT,
  approved_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dff_delivery_challan (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  challan_number TEXT NOT NULL UNIQUE,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('branch_transfer', 'corporate_sample', 'split_dispatch')),
  origin_location_code TEXT NOT NULL,
  destination_summary TEXT NOT NULL,
  gross_weight_g NUMERIC(12,3) NOT NULL CHECK (gross_weight_g > 0),
  items_json JSONB NOT NULL,
  issued_by TEXT NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dff_settlement_record (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  settlement_ref TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL CHECK (provider IN ('razorpay', 'shiprocket_cod')),
  order_id TEXT NOT NULL,
  expected_amount_paise BIGINT NOT NULL CHECK (expected_amount_paise >= 0),
  settled_amount_paise BIGINT NOT NULL CHECK (settled_amount_paise >= 0),
  gateway_fee_paise BIGINT NOT NULL DEFAULT 0 CHECK (gateway_fee_paise >= 0),
  bank_utr TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('matched', 'mismatch_exception')),
  reconciled_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Purchase-Linked Product Reviews (Sec 02 & 04 — zero fabricated reviews)
CREATE TABLE IF NOT EXISTS dff_product_review (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_slug TEXT NOT NULL,
  verified_order_id TEXT NOT NULL,
  customer_display_name TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  title TEXT NOT NULL,
  comment TEXT NOT NULL,
  moderation_status TEXT NOT NULL DEFAULT 'approved' CHECK (moderation_status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_slug, verified_order_id)
);
CREATE INDEX IF NOT EXISTS idx_dff_review_product ON dff_product_review (product_slug, moderation_status);

-- 4. Support Tickets & Corporate Gifting Leads (Sec 11 & 14)
CREATE TABLE IF NOT EXISTS dff_support_ticket (
  ticket_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('delivery_delay', 'damaged_pack', 'refund', 'general')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  subject TEXT NOT NULL,
  resolution_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dff_corporate_lead (
  lead_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  contact_phone TEXT,
  estimated_boxes INTEGER NOT NULL CHECK (estimated_boxes >= 10),
  occasion TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'quoted', 'approved', 'dispatched')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Journal Articles & SEO Redirect Registry (Sec 05)
CREATE TABLE IF NOT EXISTS dff_journal_article (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  reviewed_at DATE NOT NULL,
  summary TEXT NOT NULL,
  body_markdown TEXT NOT NULL,
  related_product_slugs TEXT[] NOT NULL DEFAULT '{}',
  faqs_json JSONB NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'approved', 'published')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dff_redirect_rule (
  from_path TEXT PRIMARY KEY,
  to_path TEXT NOT NULL,
  status_code INTEGER NOT NULL DEFAULT 301 CHECK (status_code IN (301, 302, 308)),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
