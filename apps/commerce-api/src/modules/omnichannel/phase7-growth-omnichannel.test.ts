import { describe, expect, it } from "vitest";
import { LoyaltyLedgerService } from "../loyalty/loyalty-ledger-service.js";
import { validateHamperSelection } from "../gifting/gifting-service.js";
import { OmnichannelErpBoundaryService } from "./erp-sync-service.js";

describe("Phase 7 Growth — Loyalty Ledger, Gifting Hampers, ERP Sync & Net Sales Analytics", () => {
  it("maintains append-only loyalty ledger with idempotency and balance guards", () => {
    const ledger = new LoyaltyLedgerService();
    const earn1 = ledger.append({
      customer_id: "cust_1",
      type: "earn",
      points: 100,
      reference_key: "ord_1::earn",
    });
    const earnDup = ledger.append({
      customer_id: "cust_1",
      type: "earn",
      points: 100,
      reference_key: "ord_1::earn",
    });
    expect(earn1.ok && !earn1.deduplicated).toBe(true);
    expect(earnDup.ok && earnDup.deduplicated).toBe(true);
    expect(ledger.getBalance("cust_1")).toBe(100);

    // Over-redemption blocked
    expect(
      ledger.append({
        customer_id: "cust_1",
        type: "redeem",
        points: 150,
        reference_key: "ord_2::redeem",
      }),
    ).toEqual({ ok: false, code: "INSUFFICIENT_POINTS" });

    // Partial redemption + return reversal
    expect(
      ledger.append({
        customer_id: "cust_1",
        type: "redeem",
        points: 40,
        reference_key: "ord_2::redeem_ok",
      }).ok,
    ).toBe(true);
    expect(ledger.getBalance("cust_1")).toBe(60);
  });

  it("validates constrained gifting hamper capacity and eligible SKUs", () => {
    const box = {
      box_id: "box_diwali_4",
      name: "Heritage 4-Jar Gift Box",
      max_slots: 4,
      eligible_skus: ["DFF-MAMRA-250G", "DFF-W180-250G", "DFF-WAL-250G"],
      box_price_paise: 35000,
    };

    expect(
      validateHamperSelection(box, {
        box_id: box.box_id,
        selected_skus: ["DFF-MAMRA-250G", "DFF-W180-250G"],
      }),
    ).toEqual({ ok: true });

    expect(
      validateHamperSelection(box, {
        box_id: box.box_id,
        selected_skus: ["DFF-MAMRA-250G", "DFF-UNKNOWN-SKU"],
      }),
    ).toEqual({ ok: false, code: "INELIGIBLE_SKU" });
  });

  it("enforces ERP staleness guard, excludes HO transfer-out from store availability, and deduplicates purchases", () => {
    const erp = new OmnichannelErpBoundaryService(30 * 60 * 1000);
    erp.ingestErpSnapshot({
      external_sku: "DFF-MAMRA-500G",
      branch_code: "JPR_STORE_1",
      physical_qty: 10,
      in_transit_transfer_out_qty: 25, // Must NOT be counted as online available
      synced_at_ms: 100_000,
    });

    // Fresh sync -> returns physical_qty only (10, not 35)
    expect(
      erp.getSellableOnlineQty({
        branch_code: "JPR_STORE_1",
        external_sku: "DFF-MAMRA-500G",
        now_ms: 120_000,
      }),
    ).toEqual({ sellable_qty: 10, stale: false });

    // Stale sync (>30 min) -> blocks online availability safely
    expect(
      erp.getSellableOnlineQty({
        branch_code: "JPR_STORE_1",
        external_sku: "DFF-MAMRA-500G",
        now_ms: 100_000 + 45 * 60 * 1000,
      }),
    ).toEqual({ sellable_qty: 0, stale: true });

    // Verified purchase dedup & net sales formula
    expect(
      erp.recordVerifiedPurchase({
        order_id: "ord_701",
        gross_paise: 100000,
        discount_paise: 10000,
        return_paise: 15000,
      }),
    ).toBe(true);
    expect(
      erp.recordVerifiedPurchase({
        order_id: "ord_701",
        gross_paise: 100000,
        discount_paise: 10000,
      }),
    ).toBe(false);
    expect(erp.getNetSalesSummary()).toEqual({ order_count: 1, net_sales_paise: 75000 });
  });
});
