import type {
  MarketplaceChannelCode,
  MarketplaceOperatingModel,
  MarketplaceOrderStatus,
  MarketplaceOrderType,
} from "@dff/contracts";

/**
 * Omnichannel Marketplace & Quick-Commerce Domain Contracts
 * Covers Amazon India, Flipkart, Meesho, Blinkit, Swiggy Instamart, Zepto & JioMart.
 */

export interface MarketplaceChannelConfig {
  channel: MarketplaceChannelCode;
  display_name: string;
  short_badge: string;
  brand_color: string;
  operating_model: MarketplaceOperatingModel;
  fulfillment_modes: string[];
  enabled: boolean;
  mode: "sandbox" | "live" | "disabled";
  seller_or_vendor_id: string;
  api_base_url: string;
  default_location_id: string;
  allocation_pct: number; // 0-100% of effective ATP pool exposed to this channel
  safety_buffer_units: number; // Reserved units held back before exposing stock
  min_shelf_life_pct: number; // e.g. 75% mandatory for Blinkit/Instamart/Zepto
  commission_bps: number; // Basis points: 1200 = 12.00%, 0 for Meesho
  shipping_fee_paise_default: number;
  tcs_bps: number; // GST TCS u/s 52 (50 bps = 0.50% on taxable value for B2C marketplaces)
  tds_bps: number; // Income Tax TDS u/s 194-O (10 bps = 0.10%)
  auto_stock_sync: boolean;
  auto_invoice_on_pack: boolean;
  configured: boolean;
  masked_credential: string;
  webhook_path: string;
  last_synced_at: string | null;
  updated_at: string;
}

export interface MarketplaceChannelPatch {
  enabled?: boolean;
  seller_or_vendor_id?: string;
  api_key_or_token?: string;
  api_secret_or_refresh_token?: string;
  webhook_secret?: string;
  default_location_id?: string;
  allocation_pct?: number;
  safety_buffer_units?: number;
  min_shelf_life_pct?: number;
  commission_bps?: number;
  shipping_fee_paise_default?: number;
  tcs_bps?: number;
  tds_bps?: number;
  auto_stock_sync?: boolean;
  auto_invoice_on_pack?: boolean;
}

export interface MarketplaceSkuListing {
  id: string;
  channel: MarketplaceChannelCode;
  variant_id: string;
  internal_sku: string;
  product_name: string;
  pack_label: string;
  hsn_code: string;
  gst_rate_bps: number;
  external_listing_id: string; // ASIN / FSN / Meesho Catalog ID / Blinkit Item ID / Zepto Code
  external_sku: string;
  ean_barcode: string;
  channel_mrp_paise: number;
  channel_price_paise: number;
  buffer_override_units: number;
  active: boolean;
  last_pushed_qty: number;
  sync_status: "synced" | "pending" | "error" | "paused";
  last_pushed_at: string | null;
  updated_at: string;
}

export interface MarketplaceOrderItem {
  variant_id: string;
  internal_sku: string;
  external_listing_id: string;
  product_name: string;
  hsn_code: string;
  gst_rate_bps: number;
  quantity: number;
  accepted_qty: number;
  unit_price_paise: number; // GST-inclusive selling/PO unit price
  line_total_paise: number;
  gross_weight_g: number;
  picked_batch_lot: string | null;
  picked_expiry_iso: string | null;
  remaining_shelf_life_pct: number | null;
}

export interface MarketplaceOrderRecord {
  id: string;
  channel: MarketplaceChannelCode;
  channel_name: string;
  order_type: MarketplaceOrderType;
  external_order_id: string;
  status: MarketplaceOrderStatus;
  payment_mode: "prepaid" | "cod" | "b2b_credit_30d";
  buyer_name: string;
  buyer_gstin: string | null;
  buyer_state_code: string;
  dark_store_or_city: string;
  shipping_address_line: string;
  fulfillment_location_id: string;
  sla_dispatch_by: string;
  appointment_slot: string | null;
  asn_number: string | null;
  awb_number: string | null;
  courier_name: string | null;
  items: MarketplaceOrderItem[];
  gross_amount_paise: number;
  taxable_value_paise: number;
  tax_paise: number;
  commission_paise: number;
  shipping_fee_paise: number;
  tcs_paise: number;
  tds_paise: number;
  expected_net_payout_paise: number;
  invoice_id: string | null;
  invoice_number: string | null;
  challan_number: string | null;
  grn_received_qty: number | null;
  shortage_credit_note_number: string | null;
  reservation_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface MarketplaceStockSyncLog {
  id: string;
  channel: MarketplaceChannelCode;
  internal_sku: string;
  external_listing_id: string;
  trigger_reason: string;
  master_atp_qty: number;
  safety_buffer_qty: number;
  allocation_pct: number;
  pushed_qty: number;
  mode: "sandbox" | "live";
  status: "synced" | "failed";
  error_message: string | null;
  synced_at: string;
}

export interface MarketplaceSettlementRecord {
  id: string;
  channel: MarketplaceChannelCode;
  settlement_batch_id: string;
  external_order_id: string;
  gross_amount_paise: number;
  commission_paise: number;
  shipping_fee_paise: number;
  tcs_paise: number;
  tds_paise: number;
  return_deduction_paise: number;
  expected_net_paise: number;
  settled_net_paise: number;
  variance_paise: number; // settled - expected (negative means channel overcharged/underpaid)
  bank_utr: string;
  status: "matched" | "mismatch_exception" | "pending_payout";
  reconciled_at: string;
}

export interface MarketplaceReturnRecord {
  id: string;
  channel: MarketplaceChannelCode;
  marketplace_order_id: string;
  external_order_id: string;
  internal_sku: string;
  quantity: number;
  return_type: "customer_return" | "rto" | "qcom_short_grn" | "qcom_damaged";
  warehouse_quarantine_id: string;
  auto_restocked: false;
  claim_ref: string | null;
  claim_status: "none" | "filed" | "approved" | "rejected";
  credit_note_number: string | null;
  notes: string;
  created_at: string;
}

export interface ChannelProfitabilityRow {
  channel: MarketplaceChannelCode;
  display_name: string;
  operating_model: MarketplaceOperatingModel;
  orders_count: number;
  units_sold: number;
  gross_gmv_paise: number;
  gst_tax_paise: number;
  commission_paise: number;
  shipping_fee_paise: number;
  tcs_tds_paise: number;
  return_deductions_paise: number;
  expected_net_payout_paise: number;
  settled_net_paise: number;
  variance_paise: number;
  realization_pct: number;
}
