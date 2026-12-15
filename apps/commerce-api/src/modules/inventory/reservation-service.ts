import { randomUUID } from "node:crypto";

/**
 * Phase 2 — Atomic Stock Reservation & Available-to-Promise Engine (V1.3 Sections 05, 10, T06)
 * Guarantees non-negative available stock and prevents concurrent oversell on last unit.
 */

export interface StockBalance {
  variant_id: string;
  location_id: string;
  on_hand: number;
  reserved: number;
}

export interface StockReservation {
  id: string;
  variant_id: string;
  location_id: string;
  quantity: number;
  reference_id: string; // cart/attempt/order id
  status: "active" | "consumed" | "released" | "expired";
  expires_at: number; // epoch ms
}

export class InventoryReservationService {
  private balances = new Map<string, StockBalance>();
  private reservations = new Map<string, StockReservation>();

  private key(variantId: string, locationId: string): string {
    return `${locationId}::${variantId}`;
  }

  setStock(variantId: string, locationId: string, onHand: number): void {
    if (!Number.isInteger(onHand) || onHand < 0) {
      throw new Error("INVALID_STOCK_QUANTITY");
    }
    const k = this.key(variantId, locationId);
    const existing = this.balances.get(k);
    this.balances.set(k, {
      variant_id: variantId,
      location_id: locationId,
      on_hand: onHand,
      reserved: existing?.reserved ?? 0,
    });
  }

  releaseExpired(nowMs: number = Date.now()): number {
    let releasedCount = 0;
    for (const res of this.reservations.values()) {
      if (res.status === "active" && res.expires_at <= nowMs) {
        const balance = this.balances.get(this.key(res.variant_id, res.location_id));
        if (balance) {
          balance.reserved = Math.max(0, balance.reserved - res.quantity);
        }
        res.status = "expired";
        releasedCount++;
      }
    }
    return releasedCount;
  }

  getAvailableToPromise(variantId: string, locationId: string, nowMs: number = Date.now()): number {
    this.releaseExpired(nowMs);
    const balance = this.balances.get(this.key(variantId, locationId));
    if (!balance) return 0;
    return Math.max(0, balance.on_hand - balance.reserved);
  }

  /**
   * Atomically reserves stock for a checkout attempt with TTL.
   * Synchronous critical section guarantees two concurrent shoppers cannot reserve the last unit (T06).
   */
  reserve(params: {
    variant_id: string;
    location_id: string;
    quantity: number;
    reference_id: string;
    ttl_ms?: number;
    now_ms?: number;
  }): { ok: true; reservation: StockReservation } | { ok: false; code: "INSUFFICIENT_STOCK" } {
    const now = params.now_ms ?? Date.now();
    this.releaseExpired(now);

    if (!Number.isInteger(params.quantity) || params.quantity <= 0) {
      return { ok: false, code: "INSUFFICIENT_STOCK" };
    }

    const k = this.key(params.variant_id, params.location_id);
    const balance = this.balances.get(k);
    if (!balance) {
      return { ok: false, code: "INSUFFICIENT_STOCK" };
    }

    const available = balance.on_hand - balance.reserved;
    if (available < params.quantity) {
      return { ok: false, code: "INSUFFICIENT_STOCK" };
    }

    balance.reserved += params.quantity;
    const reservation: StockReservation = {
      id: randomUUID(),
      variant_id: params.variant_id,
      location_id: params.location_id,
      quantity: params.quantity,
      reference_id: params.reference_id,
      status: "active",
      expires_at: now + (params.ttl_ms ?? 15 * 60 * 1000),
    };
    this.reservations.set(reservation.id, reservation);

    return { ok: true, reservation: { ...reservation } };
  }

  /** Consumes an active reservation when an order is confirmed/paid. */
  consume(reservationId: string, nowMs: number = Date.now()): boolean {
    this.releaseExpired(nowMs);
    const res = this.reservations.get(reservationId);
    if (!res || res.status !== "active") return false;

    const balance = this.balances.get(this.key(res.variant_id, res.location_id));
    if (!balance) return false;

    balance.reserved = Math.max(0, balance.reserved - res.quantity);
    balance.on_hand = Math.max(0, balance.on_hand - res.quantity);
    res.status = "consumed";
    return true;
  }

  /** Releases an active reservation on payment failure or cancellation. */
  release(reservationId: string): boolean {
    const res = this.reservations.get(reservationId);
    if (!res || res.status !== "active") return false;

    const balance = this.balances.get(this.key(res.variant_id, res.location_id));
    if (balance) {
      balance.reserved = Math.max(0, balance.reserved - res.quantity);
    }
    res.status = "released";
    return true;
  }
}
