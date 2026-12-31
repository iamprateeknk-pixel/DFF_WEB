/**
 * Invexa One Billing & Unified Loyalty Integration Contracts
 * Strictly adheres to: Website_to_Invexa_One_Billing_Developer_Guide_v2.pdf
 * - Money in integer paise, GST in basis points, UTC timestamps, snake_case fields
 * - All 10 POST calls: check, shipments, delivered, returns, undelivered, bills,
 *   points/balance, points/hold, points/confirm, points/release
 */

export type InvexaCallName =
  | "check"
  | "shipments"
  | "delivered"
  | "returns"
  | "undelivered"
  | "bills"
  | "points/balance"
  | "points/hold"
  | "points/confirm"
  | "points/release";

export type InvexaChannel =
  | "website"
  | "amazon"
  | "flipkart"
  | "meesho"
  | "myntra"
  | "ajio"
  | "nykaa"
  | "blinkit"
  | "zepto";

export type InvexaRefundMethod = "razorpay" | "upi" | "bank" | "none" | "marketplace";

export type InvexaReturnCondition = "good" | "damaged";

export type InvexaHoldForReason = "eway_bill" | "einvoice";

export type ParcelBillingStatus = "not_billed" | "billing" | "billed" | "needs_attention";

export interface InvexaFieldError {
  field: string;
  code: string;
  message: string;
}

export interface InvexaErrorBody {
  code: string;
  message: string;
  retryable: boolean;
  fieldErrors?: InvexaFieldError[];
  traceId?: string;
}

export interface InvexaCallResult<T> {
  status: number;
  ok: boolean;
  answer: T | InvexaErrorBody;
  network_error?: boolean;
}

// --- 1. Call: check ---
export interface InvexaCheckRequest {
  skus: string[];
}

export interface InvexaCheckItem {
  sku: string;
  found: boolean;
  hsn_code?: string;
  gst_rate_bps?: number;
}

export interface InvexaCheckResponse {
  ok: boolean;
  company: string;
  ships_from: string;
  items: InvexaCheckItem[];
}

// --- 2. Call: shipments ---
export interface InvexaShipmentCustomer {
  name?: string;
  phone?: string;
  email?: string | null;
  line1?: string;
  line2?: string;
  city?: string;
  state: string; // Delivery State by name or 2-digit GST code
  pincode: string; // 6-digit PIN
  gstin?: string | null;
}

export interface InvexaShipmentLine {
  line_id: string; // <=40 [A-Za-z0-9_-]
  sku: string;
  qty: number;
  unit_price_paise: number; // Per pack, GST included, before discount
  allocated_discount_paise?: number; // Whole-line coupon/offer discount (NEVER reward points!)
  gst_rate_bps?: number; // Optional verification against Invexa One item master
}

export interface InvexaShipmentsRequest {
  order_id: string;
  parcel_id: string;
  ordered_at: string; // UTC ISO
  channel?: InvexaChannel;
  channel_order_id?: string;
  payment_method?: "prepaid" | "cod"; // Omitted for marketplace orders
  payment_id?: string; // Razorpay pay_... for prepaid website orders
  customer: InvexaShipmentCustomer;
  carrier?: string;
  awb?: string;
  lines: InvexaShipmentLine[];
  member_phone?: string; // Signed-in website customer mobile (even when 0 points used)
  points_used?: number; // Out of held points for this order
  shipping_paise?: number; // First parcel only on split orders
  cod_fee_paise?: number; // First parcel only on split orders
  grand_total_paise: number; // Exact sum(unit_price*qty - allocated_discount) + shipping + cod_fee (points do NOT lower it!)
}

export interface InvexaShipmentsResponse {
  order_id: string;
  parcel_id: string;
  invoice_number: string;
  invoice_date: string;
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
  document_url: string;
  points_used?: number;
  points_value_paise?: number;
  to_pay_paise?: number;
  points_balance?: number;
  hold_for: InvexaHoldForReason[];
  repeated: boolean;
}

// --- 3. Call: delivered ---
export interface InvexaDeliveredRequest {
  order_id: string;
  parcel_id: string;
}

export interface InvexaDeliveredResponse {
  order_id: string;
  parcel_id: string;
  delivered: boolean;
  repeated: boolean;
}

// --- 4. Call: bills ---
export interface InvexaBillsRequest {
  order_id: string;
  parcel_id: string;
}

export interface InvexaBillDocument {
  kind: "invoice" | "credit_note";
  number: string;
  date: string;
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
  document_url: string;
}

export interface InvexaBillsResponse {
  order_id: string;
  parcel_id: string;
  status: "picking" | "packed" | "shipped" | "delivered" | "undelivered" | "cancelled";
  points_balance?: number;
  bills: InvexaBillDocument[];
}

// --- 5. Call: returns ---
export interface InvexaReturnLine {
  line_id: string;
  qty: number;
  condition: InvexaReturnCondition;
}

export interface InvexaReturnsRequest {
  return_id: string;
  order_id: string;
  parcel_id: string;
  reason: string;
  refund_method: InvexaRefundMethod;
  refund_reference?: string;
  lines: InvexaReturnLine[];
}

export interface InvexaReturnsResponse {
  return_id: string;
  credit_note_number: string;
  credit_note_date: string;
  invoice_number: string;
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
  document_url: string;
  points_returned: number;
  points_taken_back: number;
  points_balance: number;
  refund_paise: number;
  repeated: boolean;
}

// --- 6. Call: undelivered ---
export interface InvexaUndeliveredRequest {
  order_id: string;
  parcel_id: string;
  condition: InvexaReturnCondition;
  reason: string;
}

export type InvexaUndeliveredResponse = Omit<InvexaReturnsResponse, "return_id">;

// --- 7-10. Unified Reward Points Calls ---
export interface InvexaPointsBalanceRequest {
  phone: string;
  goods_total_paise?: number;
}

export interface InvexaPointsHistoryEntry {
  at: string;
  type: "earn" | "redeem" | "return" | "take_back" | "expire";
  points: number;
  balance: number;
}

export interface InvexaPointsBalanceResponse {
  points_on: boolean;
  member: boolean;
  balance: number;
  point_value_paise: number;
  balance_value_paise: number;
  min_points: number;
  max_share_bps: number;
  usable_points: number;
  expiring: { points: number; on: string } | null;
  history: InvexaPointsHistoryEntry[];
}

export interface InvexaPointsHoldRequest {
  order_id: string;
  phone: string;
  points: number;
  goods_total_paise: number;
}

export interface InvexaPointsHoldResponse {
  order_id: string;
  points: number;
  value_paise: number;
  confirmed: boolean;
  held_until: string;
  balance: number;
}

export interface InvexaPointsConfirmRequest {
  order_id: string;
}

export interface InvexaPointsConfirmResponse {
  order_id: string;
  points: number;
  value_paise: number;
  confirmed: boolean;
  held_until: string;
}

export interface InvexaPointsReleaseRequest {
  order_id: string;
}

export interface InvexaPointsReleaseResponse {
  order_id: string;
  points_returned: number;
  balance: number;
}

// --- Website-side Saved Billing Records (Section 3 & 8) ---
export interface InvexaParcelBillingRecord {
  key: string; // `${order_id}::${parcel_id}`
  order_id: string;
  parcel_id: string;
  channel: InvexaChannel;
  channel_order_id: string | null;
  issued_by: "invexa" | "website";
  billing_status: ParcelBillingStatus;
  external_number: string | null;
  invoice_date: string | null;
  external_url: string | null;
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
  points_used: number;
  points_value_paise: number;
  to_pay_paise: number;
  hold_for: InvexaHoldForReason[];
  locked_after_billing: boolean;
  delivered: boolean;
  undelivered: boolean;
  last_error_code: string | null;
  last_error_message: string | null;
  last_field_errors: InvexaFieldError[];
  retry_count: number;
  next_retry_at: string | null;
  first_attempt_at: string | null;
  dead_lettered: boolean;
  last_payload: InvexaShipmentsRequest | null;
  bills: InvexaBillDocument[];
  updated_at: string;
}

export interface InvexaReturnBillingRecord {
  return_id: string;
  order_id: string;
  parcel_id: string;
  issued_by: "invexa" | "website";
  status: "pending" | "credited" | "needs_attention";
  credit_note_number: string | null;
  credit_note_date: string | null;
  invoice_number: string | null;
  external_url: string | null;
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
  points_returned: number;
  points_taken_back: number;
  points_balance: number;
  refund_paise: number;
  refund_method: InvexaRefundMethod;
  refund_reference: string | null;
  error_code: string | null;
  error_message: string | null;
  last_payload: InvexaReturnsRequest | null;
  updated_at: string;
}
