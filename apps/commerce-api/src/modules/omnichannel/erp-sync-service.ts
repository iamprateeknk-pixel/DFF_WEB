/**
 * Phase 7 — Logic ERP / Invexa Sync Boundary, 6-Store Routing & Verified Analytics
 * Covers V1.3 Sections 10 & 14:
 * - Logic ERP staleness guard blocks online availability if sync exceeds max threshold
 * - HO-to-store transfer-out is NEVER counted as available store inventory until verified store receipt
 * - Purchase analytics deduplicated by verified order_id; net sales = gross - discounts - returns
 */

export interface ErpStockSnapshot {
  external_sku: string;
  branch_code: string;
  physical_qty: number;
  in_transit_transfer_out_qty: number; // Excluded from store online availability!
  synced_at_ms: number;
}

export class OmnichannelErpBoundaryService {
  private snapshots = new Map<string, ErpStockSnapshot>();
  private verifiedPurchases = new Map<
    string,
    { gross_paise: number; discount_paise: number; return_paise: number }
  >();

  constructor(private readonly maxStalenessMs: number = 30 * 60 * 1000) {}

  ingestErpSnapshot(snapshot: ErpStockSnapshot): void {
    const key = `${snapshot.branch_code}::${snapshot.external_sku}`;
    this.snapshots.set(key, { ...snapshot });
  }

  /**
   * Returns sellable online quantity for a store/warehouse branch.
   * Returns 0 with stale=true if ERP sync is stale beyond threshold.
   * Never adds in_transit_transfer_out_qty to online availability.
   */
  getSellableOnlineQty(params: {
    branch_code: string;
    external_sku: string;
    now_ms?: number;
  }): { sellable_qty: number; stale: boolean } {
    const now = params.now_ms ?? Date.now();
    const snap = this.snapshots.get(`${params.branch_code}::${params.external_sku}`);
    if (!snap) return { sellable_qty: 0, stale: true };

    if (now - snap.synced_at_ms > this.maxStalenessMs) {
      return { sellable_qty: 0, stale: true };
    }

    return { sellable_qty: Math.max(0, snap.physical_qty), stale: false };
  }

  /** Deduplicated verified purchase measurement (V1.3 Section 14). */
  recordVerifiedPurchase(params: {
    order_id: string;
    gross_paise: number;
    discount_paise: number;
    return_paise?: number;
  }): boolean {
    if (this.verifiedPurchases.has(params.order_id)) {
      return false; // Deduplicated — never double-count purchase
    }
    this.verifiedPurchases.set(params.order_id, {
      gross_paise: params.gross_paise,
      discount_paise: params.discount_paise,
      return_paise: params.return_paise ?? 0,
    });
    return true;
  }

  getNetSalesSummary(): { order_count: number; net_sales_paise: number } {
    let net = 0;
    for (const p of this.verifiedPurchases.values()) {
      net += p.gross_paise - p.discount_paise - p.return_paise;
    }
    return { order_count: this.verifiedPurchases.size, net_sales_paise: net };
  }
}
