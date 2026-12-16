import { createHmac, timingSafeEqual } from "node:crypto";
import type { ParcelStatus } from "@dff/contracts";

/**
 * Phase 6 — Branded Tracking Timeline, NDR/RTO Exception Resolution & Signed Guest Tokens
 * (V1.3 Section 09, T09)
 */

export interface TrackingEventRecord {
  provider_event_key: string;
  status: ParcelStatus;
  description: string;
  occurred_at: string;
  received_at: string;
}

export interface ParcelTimeline {
  parcel_id: string;
  order_id: string;
  carrier_name: string;
  awb_number: string;
  current_status: ParcelStatus;
  estimated_delivery_date?: string | null;
  exception_resolution_note?: string | null;
  last_synced_at: string;
  events: TrackingEventRecord[];
}

export interface RedactedTrackingView {
  order_id: string;
  recipient_city_state: string;
  parcels: ParcelTimeline[];
}

const TERMINAL_STATUSES = new Set<ParcelStatus>(["delivered"]);

export class BrandedTrackingService {
  private parcels = new Map<string, ParcelTimeline>();
  private eventKeysByParcel = new Map<string, Set<string>>();
  private orderLocationLabel = new Map<string, string>();

  constructor(private readonly tokenSecret: string = "local-dev-tracking-secret") {}

  registerParcel(params: {
    parcel_id: string;
    order_id: string;
    carrier_name: string;
    awb_number: string;
    recipient_city_state: string;
    estimated_delivery_date?: string | null;
  }): void {
    this.orderLocationLabel.set(params.order_id, params.recipient_city_state);
    this.parcels.set(params.parcel_id, {
      parcel_id: params.parcel_id,
      order_id: params.order_id,
      carrier_name: params.carrier_name,
      awb_number: params.awb_number,
      current_status: "awb_assigned",
      estimated_delivery_date: params.estimated_delivery_date ?? null,
      exception_resolution_note: null,
      last_synced_at: new Date().toISOString(),
      events: [],
    });
    this.eventKeysByParcel.set(params.parcel_id, new Set());
  }

  updateParcelCarrierAwb(params: {
    order_id: string;
    parcel_id?: string;
    carrier_name: string;
    awb_number: string;
  }): ParcelTimeline | null {
    const target = params.parcel_id
      ? this.parcels.get(params.parcel_id)
      : [...this.parcels.values()].find((p) => p.order_id === params.order_id);
    if (!target) return null;
    target.carrier_name = params.carrier_name;
    target.awb_number = params.awb_number;
    target.last_synced_at = new Date().toISOString();
    return structuredClone(target);
  }

  ingestEvent(params: {
    parcel_id: string;
    provider_event_key: string;
    status: ParcelStatus;
    description: string;
    occurred_at: string;
    now_iso?: string;
  }): { ok: true; deduplicated: boolean } | { ok: false; code: "PARCEL_NOT_FOUND" } {
    const parcel = this.parcels.get(params.parcel_id);
    const seen = this.eventKeysByParcel.get(params.parcel_id);
    if (!parcel || !seen) return { ok: false, code: "PARCEL_NOT_FOUND" };

    if (seen.has(params.provider_event_key)) {
      return { ok: true, deduplicated: true };
    }
    seen.add(params.provider_event_key);

    const receivedAt = params.now_iso ?? new Date().toISOString();
    parcel.events.push({
      provider_event_key: params.provider_event_key,
      status: params.status,
      description: params.description,
      occurred_at: params.occurred_at,
      received_at: receivedAt,
    });
    parcel.events.sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at));
    parcel.last_synced_at = receivedAt;

    if (!TERMINAL_STATUSES.has(parcel.current_status)) {
      const latestEvent = parcel.events[parcel.events.length - 1];
      if (latestEvent) {
        parcel.current_status = latestEvent.status;
      }
    }

    return { ok: true, deduplicated: false };
  }

  /** Admin NDR / RTO / Delay / Damaged Parcel Resolution (V1.3 Section 09). */
  recordExceptionResolution(params: {
    parcel_id: string;
    status: Extract<ParcelStatus, "ndr" | "rto" | "exception" | "lost" | "damaged" | "in_transit">;
    resolution_note: string;
    revised_eta_date?: string | null;
  }): ParcelTimeline | null {
    const parcel = this.parcels.get(params.parcel_id);
    if (!parcel) return null;
    parcel.exception_resolution_note = params.resolution_note;
    if (params.revised_eta_date !== undefined) {
      parcel.estimated_delivery_date = params.revised_eta_date;
    }
    this.ingestEvent({
      parcel_id: params.parcel_id,
      provider_event_key: `admin_res_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      status: params.status,
      description: `Operations Resolution: ${params.resolution_note}`,
      occurred_at: new Date().toISOString(),
    });
    return structuredClone(parcel);
  }

  listAllParcels(): ParcelTimeline[] {
    return [...this.parcels.values()].map((p) => structuredClone(p));
  }

  listParcelsByOrder(orderId: string): ParcelTimeline[] {
    return [...this.parcels.values()]
      .filter((p) => p.order_id === orderId)
      .map((p) => structuredClone(p));
  }

  /** Creates a signed expiring guest tracking token (no PII embedded). */
  createGuestToken(orderId: string, expiresAtMs: number): string {
    const payload = `${orderId}.${expiresAtMs}`;
    const sig = createHmac("sha256", this.tokenSecret).update(payload).digest("hex");
    return Buffer.from(`${payload}.${sig}`).toString("base64url");
  }

  /** Verifies guest token and returns redacted split-parcel timelines (T09). */
  getTrackingByGuestToken(
    token: string,
    nowMs: number = Date.now(),
  ): { ok: true; data: RedactedTrackingView } | { ok: false; code: "INVALID_TOKEN" | "TOKEN_EXPIRED" } {
    let decoded: string;
    try {
      decoded = Buffer.from(token, "base64url").toString("utf8");
    } catch {
      return { ok: false, code: "INVALID_TOKEN" };
    }

    const parts = decoded.split(".");
    if (parts.length !== 3) return { ok: false, code: "INVALID_TOKEN" };
    const [orderId, expStr, providedSig] = parts;
    if (!orderId || !expStr || !providedSig) return { ok: false, code: "INVALID_TOKEN" };

    const expectedSig = createHmac("sha256", this.tokenSecret)
      .update(`${orderId}.${expStr}`)
      .digest("hex");

    const a = Buffer.from(expectedSig, "utf8");
    const b = Buffer.from(providedSig, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return { ok: false, code: "INVALID_TOKEN" };
    }

    const expMs = Number(expStr);
    if (!Number.isFinite(expMs) || nowMs > expMs) {
      return { ok: false, code: "TOKEN_EXPIRED" };
    }

    const orderParcels = [...this.parcels.values()]
      .filter((p) => p.order_id === orderId)
      .map((p) => structuredClone(p));

    return {
      ok: true,
      data: {
        order_id: orderId,
        recipient_city_state: this.orderLocationLabel.get(orderId) ?? "India",
        parcels: orderParcels,
      },
    };
  }
}
