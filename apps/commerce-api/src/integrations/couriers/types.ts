import type { CourierProvider, ParcelStatus } from "@dff/contracts";
import type { ProviderCourierQuote } from "../../modules/fulfillment/courier-policy.js";

/**
 * Unified Multi-Courier Adapter Contract for DFFCommerce OS
 * Supports: Blue Dart, Delhivery, Shiprocket, and Shipmozo (Shipmojo)
 * Lifecycle:
 *   1. Rate & Serviceability Quote (Select Courier + Price)
 *   2. Packing Manifest, Shipment Creation & AWB + Label Generation
 *   3. Warehouse Pickup Scheduling
 *   4. Live Tracking Sync (for Admin & Branded Customer `/track` Timeline)
 *   5. Inbound Webhook Verification & Normalization
 */

export interface CourierRateQuery {
  pickup_pin: string;
  delivery_pin: string;
  gross_weight_g: number;
  declared_value_paise?: number;
  cod?: boolean;
}

export interface CourierRateOption extends ProviderCourierQuote {
  provider: CourierProvider;
  mode: "live" | "sandbox";
}

export interface CreateShipmentRequest {
  order_id: string;
  fulfillment_id: string;
  provider_service_id: string;
  pickup_pin: string;
  delivery_pin: string;
  delivery_city: string;
  delivery_state: string;
  recipient_name: string;
  recipient_phone: string;
  address_line1: string;
  gross_weight_g: number;
  length_cm?: number;
  breadth_cm?: number;
  height_cm?: number;
  payment_method: "prepaid" | "cod";
  order_total_paise: number;
  items: Array<{ sku: string; name: string; quantity: number; unit_price_paise: number }>;
}

export interface CreatedShipmentResult {
  provider: CourierProvider;
  provider_service_id: string;
  provider_order_id: string;
  provider_shipment_id: string;
  awb_number: string;
  label_url: string;
  manifest_id: string;
  packing_slip_url: string;
  mode: "live" | "sandbox";
  created_at: string;
}

export interface PickupScheduleResult {
  provider: CourierProvider;
  awb_number: string;
  pickup_scheduled: boolean;
  pickup_token: string;
  scheduled_date: string;
  mode: "live" | "sandbox";
}

export interface NormalizedTrackingCheckpoint {
  provider_event_id: string;
  status: ParcelStatus;
  location: string;
  raw_message: string;
  occurred_at: string;
}

export interface LiveTrackingResult {
  provider: CourierProvider;
  awb_number: string;
  current_status: ParcelStatus;
  eta_iso: string | null;
  checkpoints: NormalizedTrackingCheckpoint[];
  mode: "live" | "sandbox";
  synced_at: string;
}

export interface CourierProviderAdapter {
  readonly provider: CourierProvider;
  isLiveConfigured(): boolean;

  /** 1. Check PIN serviceability & fetch live freight rate + ETA */
  fetchRates(query: CourierRateQuery): Promise<CourierRateOption[]>;

  /** 2. Create packing manifest, shipment order, AWB & printable shipping label */
  createShipmentAndAwb(req: CreateShipmentRequest): Promise<CreatedShipmentResult>;

  /** 3. Schedule warehouse courier pickup / handover */
  schedulePickup(awbNumber: string, pickupDateIso?: string): Promise<PickupScheduleResult>;

  /** 4. Pull live tracking checkpoints from provider API */
  fetchLiveTracking(awbNumber: string): Promise<LiveTrackingResult>;

  /** 5. Verify webhook token/signature & normalize inbound tracking payload */
  normalizeWebhook(
    headers: Record<string, string | string[] | undefined>,
    payload: Record<string, unknown>,
  ): {
    ok: true;
    awb_number: string;
    checkpoint: NormalizedTrackingCheckpoint;
  } | {
    ok: false;
    code: "UNAUTHORIZED_WEBHOOK" | "INVALID_PAYLOAD";
  };
}

/** Shared status mapper from raw Indian courier scan strings -> canonical ParcelStatus */
export function mapRawCourierStatus(raw: string): ParcelStatus {
  const s = raw.trim().toLowerCase();
  if (s.includes("deliver") && !s.includes("out") && !s.includes("undeliver")) return "delivered";
  if (s.includes("out for delivery") || s.includes("ofd") || s.includes("out_for_delivery")) {
    return "out_for_delivery";
  }
  if (s.includes("ndr") || s.includes("undeliver") || s.includes("not available")) return "ndr";
  if (s.includes("rto") || s.includes("return to origin")) return "rto";
  if (s.includes("lost")) return "lost";
  if (s.includes("damage")) return "damaged";
  if (s.includes("in transit") || s.includes("in_transit") || s.includes("dispatched") || s.includes("hub") || s.includes("manifested") || s.includes("reached")) {
    return "in_transit";
  }
  if (s.includes("picked") || s.includes("pickup done") || s.includes("collected")) {
    return "picked_up";
  }
  if (s.includes("pickup") || s.includes("scheduled")) return "pickup_scheduled";
  if (s.includes("exception") || s.includes("delay") || s.includes("hold")) return "exception";
  return "awb_assigned";
}

/** Bounded fetch helper with AbortController timeout (default 4.5s) */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number = 4500,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}
