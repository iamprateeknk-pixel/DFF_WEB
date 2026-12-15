import { randomUUID } from "node:crypto";

/**
 * Phase 7 — Append-Only Loyalty Ledger (V1.3 Section 14)
 * Supports earn, redeem, reverse (on return), and expire with strict idempotency.
 */

export interface LoyaltyLedgerEntry {
  readonly id: string;
  readonly customer_id: string;
  readonly type: "earn" | "redeem" | "reverse" | "expire";
  readonly delta_points: number;
  readonly reference_key: string;
  readonly created_at: string;
}

export class LoyaltyLedgerService {
  private entries: LoyaltyLedgerEntry[] = [];
  private seenReferenceKeys = new Set<string>();

  getBalance(customerId: string): number {
    return this.entries
      .filter((e) => e.customer_id === customerId)
      .reduce((sum, e) => sum + e.delta_points, 0);
  }

  append(params: {
    customer_id: string;
    type: LoyaltyLedgerEntry["type"];
    points: number;
    reference_key: string;
  }): { ok: true; entry: LoyaltyLedgerEntry; deduplicated: boolean } | { ok: false; code: "INSUFFICIENT_POINTS" | "INVALID_POINTS" } {
    if (!Number.isInteger(params.points) || params.points <= 0) {
      return { ok: false, code: "INVALID_POINTS" };
    }

    if (this.seenReferenceKeys.has(params.reference_key)) {
      const existing = this.entries.find((e) => e.reference_key === params.reference_key)!;
      return { ok: true, entry: existing, deduplicated: true };
    }

    const isDebit = params.type === "redeem" || params.type === "reverse" || params.type === "expire";
    const delta = isDebit ? -params.points : params.points;

    if (params.type === "redeem" && this.getBalance(params.customer_id) < params.points) {
      return { ok: false, code: "INSUFFICIENT_POINTS" };
    }

    const entry: LoyaltyLedgerEntry = Object.freeze({
      id: randomUUID(),
      customer_id: params.customer_id,
      type: params.type,
      delta_points: delta,
      reference_key: params.reference_key,
      created_at: new Date().toISOString(),
    });

    this.entries.push(entry);
    this.seenReferenceKeys.add(params.reference_key);
    return { ok: true, entry, deduplicated: false };
  }

  getCustomerLedger(customerId: string): ReadonlyArray<LoyaltyLedgerEntry> {
    return this.entries.filter((e) => e.customer_id === customerId);
  }
}
