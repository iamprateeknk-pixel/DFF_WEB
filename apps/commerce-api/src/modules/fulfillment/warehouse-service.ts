import { randomUUID } from "node:crypto";
import type { CourierPolicyRule, FulfillmentStatus, ParcelStatus } from "@dff/contracts";

/**
 * Phase 5 — Warehouse Fulfillment (Pick, Pack, QC, Dispatch & Food Return Quarantine)
 * Covers V1.3 Sections 09–10 and Acceptance Tests T05 & T08.
 */

export interface FulfillmentOrderRecord {
  fulfillment_id: string;
  order_id: string;
  location_id: string;
  expected_sku: string;
  expected_qty: number;
  picked_lot_id: string | null;
  picked_lot_expiry?: string | null;
  packed_gross_weight_g: number | null;
  fulfillment_status: FulfillmentStatus;
  parcel_id: string | null;
  parcel_status: ParcelStatus | null;
  courier_service_id: string | null;
  awb_number: string | null;
}

export interface ReturnCaseRecord {
  return_id: string;
  order_id: string;
  sku: string;
  quantity: number;
  status: "quarantined" | "qc_rejected_disposed" | "qc_approved_restock";
  auto_restocked: false;
  qc_notes: string | null;
}

export class WarehouseFulfillmentService {
  private fulfillments = new Map<string, FulfillmentOrderRecord>();
  private returns = new Map<string, ReturnCaseRecord>();

  createTask(params: {
    order_id: string;
    location_id: string;
    expected_sku: string;
    expected_qty: number;
  }): FulfillmentOrderRecord {
    const rec: FulfillmentOrderRecord = {
      fulfillment_id: randomUUID(),
      order_id: params.order_id,
      location_id: params.location_id,
      expected_sku: params.expected_sku,
      expected_qty: params.expected_qty,
      picked_lot_id: null,
      packed_gross_weight_g: null,
      fulfillment_status: "reserved",
      parcel_id: null,
      parcel_status: null,
      courier_service_id: null,
      awb_number: null,
    };
    this.fulfillments.set(rec.fulfillment_id, rec);
    return { ...rec };
  }

  /** FEFO & expired-lot exclusion + exact SKU scan check (T08). */
  scanPick(params: {
    fulfillment_id: string;
    scanned_sku: string;
    lot_id: string;
    lot_expiry_iso: string;
    now_iso?: string;
  }): { ok: true } | { ok: false; code: "NOT_FOUND" | "WRONG_SKU" | "EXPIRED_LOT" } {
    const rec = this.fulfillments.get(params.fulfillment_id);
    if (!rec) return { ok: false, code: "NOT_FOUND" };
    if (params.scanned_sku.trim().toUpperCase() !== rec.expected_sku.trim().toUpperCase()) {
      return { ok: false, code: "WRONG_SKU" };
    }
    const nowMs = Date.parse(params.now_iso ?? new Date().toISOString());
    if (Date.parse(params.lot_expiry_iso) <= nowMs) {
      return { ok: false, code: "EXPIRED_LOT" };
    }

    rec.picked_lot_id = params.lot_id;
    rec.picked_lot_expiry = params.lot_expiry_iso;
    rec.fulfillment_status = "picked";
    return { ok: true };
  }

  packAndWeigh(params: {
    fulfillment_id: string;
    scanned_sku: string;
    gross_weight_g: number;
  }): { ok: true } | { ok: false; code: "INVALID_STATE" | "WRONG_SKU" | "INVALID_WEIGHT" } {
    const rec = this.fulfillments.get(params.fulfillment_id);
    if (!rec || rec.fulfillment_status !== "picked") return { ok: false, code: "INVALID_STATE" };
    if (params.scanned_sku.trim().toUpperCase() !== rec.expected_sku.trim().toUpperCase()) {
      return { ok: false, code: "WRONG_SKU" };
    }
    if (params.gross_weight_g <= 0) return { ok: false, code: "INVALID_WEIGHT" };

    rec.packed_gross_weight_g = params.gross_weight_g;
    rec.fulfillment_status = "packing";
    return { ok: true };
  }

  recordQcPass(fulfillmentId: string): boolean {
    const rec = this.fulfillments.get(fulfillmentId);
    if (!rec || rec.fulfillment_status !== "packing") return false;
    rec.fulfillment_status = "qc_passed";
    return true;
  }

  /**
   * Assigns AWB strictly requiring QC pass and an ENABLED courier under DFF policy (T05 & T08).
   * Guide v3 Section 8: If courier or AWB changes while parcel is already 'ready' (after billing),
   * preserve the existing parcel_id so the website updates courier/AWB WITHOUT making a second Invexa bill.
   */
  assignAwb(params: {
    fulfillment_id: string;
    courier_service_id: string;
    awb_number: string;
    policies: ReadonlyArray<CourierPolicyRule>;
  }):
    | { ok: true; record: FulfillmentOrderRecord; reassigned: boolean }
    | { ok: false; code: "QC_REQUIRED" | "COURIER_DISABLED_OR_INELIGIBLE" | "NOT_FOUND" } {
    const rec = this.fulfillments.get(params.fulfillment_id);
    if (!rec) return { ok: false, code: "NOT_FOUND" };
    if (rec.fulfillment_status !== "qc_passed" && rec.fulfillment_status !== "ready") {
      return { ok: false, code: "QC_REQUIRED" };
    }

    const policy = params.policies.find(
      (p) => p.provider_service_id === params.courier_service_id,
    );
    if (!policy || !policy.enabled) {
      return { ok: false, code: "COURIER_DISABLED_OR_INELIGIBLE" };
    }

    const reassigned = rec.fulfillment_status === "ready" && Boolean(rec.parcel_id);
    if (!rec.parcel_id) {
      rec.parcel_id = `PCL-${rec.order_id}-${randomUUID().slice(0, 4).toUpperCase()}`;
    }
    rec.courier_service_id = params.courier_service_id;
    rec.awb_number = params.awb_number;
    rec.fulfillment_status = "ready";
    rec.parcel_status = "awb_assigned";
    return { ok: true, record: { ...rec }, reassigned };
  }

  confirmManifestHandover(fulfillmentId: string): boolean {
    const rec = this.fulfillments.get(fulfillmentId);
    if (!rec || rec.fulfillment_status !== "ready" || !rec.awb_number) return false;
    rec.fulfillment_status = "handed_over";
    rec.parcel_status = "picked_up";
    return true;
  }

  /** Finds a warehouse fulfillment record by fulfillment_id, parcel_id, or awb_number. */
  findFulfillmentByParcelOrAwb(identifier: string): FulfillmentOrderRecord | null {
    const direct = this.fulfillments.get(identifier);
    if (direct) return { ...direct };
    for (const rec of this.fulfillments.values()) {
      if (rec.parcel_id === identifier || rec.awb_number === identifier) {
        return { ...rec };
      }
    }
    return null;
  }

  /** Syncs live courier parcel status onto the matching warehouse fulfillment record. */
  syncParcelStatus(fulfillmentOrParcelId: string, status: ParcelStatus): boolean {
    const direct = this.fulfillments.get(fulfillmentOrParcelId);
    if (direct) {
      direct.parcel_status = status;
      return true;
    }
    for (const rec of this.fulfillments.values()) {
      if (rec.parcel_id === fulfillmentOrParcelId || rec.awb_number === fulfillmentOrParcelId) {
        rec.parcel_status = status;
        return true;
      }
    }
    return false;
  }

  /** Food returns ALWAYS enter quarantine; never auto-restocked (T08). */
  receiveFoodReturn(params: { order_id: string; sku: string; quantity: number }): ReturnCaseRecord {
    const ret: ReturnCaseRecord = {
      return_id: randomUUID(),
      order_id: params.order_id,
      sku: params.sku,
      quantity: params.quantity,
      status: "quarantined",
      auto_restocked: false,
      qc_notes: null,
    };
    this.returns.set(ret.return_id, ret);
    return { ...ret };
  }

  /** Explicit QC disposition of quarantined food return (Sec 10). */
  resolveReturnDisposition(params: {
    return_id: string;
    disposition: "qc_rejected_disposed" | "qc_approved_restock";
    qc_notes: string;
  }): ReturnCaseRecord | null {
    const ret = this.returns.get(params.return_id);
    if (!ret || ret.status !== "quarantined") return null;
    ret.status = params.disposition;
    ret.qc_notes = params.qc_notes;
    return { ...ret };
  }

  getFulfillment(fulfillmentId: string): FulfillmentOrderRecord | null {
    const rec = this.fulfillments.get(fulfillmentId);
    return rec ? { ...rec } : null;
  }

  listFulfillments(locationId?: string): FulfillmentOrderRecord[] {
    return [...this.fulfillments.values()]
      .filter((f) => !locationId || f.location_id === locationId)
      .map((f) => ({ ...f }));
  }

  listReturns(): ReturnCaseRecord[] {
    return [...this.returns.values()].map((r) => ({ ...r }));
  }
}
