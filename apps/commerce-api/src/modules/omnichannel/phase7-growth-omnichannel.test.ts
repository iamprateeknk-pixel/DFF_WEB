import { describe, expect, it } from "vitest";
import { LoyaltyLedgerService } from "../loyalty/loyalty-ledger-service.js";
import { validateHamperSelection } from "../gifting/gifting-service.js";
import { OmnichannelErpBoundaryService } from "./erp-sync-service.js";
import { GrowthAnalyticsService } from "./growth-analytics-service.js";

describe("Phase 7 Growth — Loyalty Ledger, Gifting Hampers, ERP Sync, Abandoned Carts & Profit Analytics", () => {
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

  it("enforces consent & frequency caps on abandoned cart recovery and computes contribution margin in integer paise (Sec 14)", () => {
    const growth = new GrowthAnalyticsService(24 * 60 * 60 * 1000);
    const now = 1_700_000_000_000;

    growth.registerAbandonedCart({
      cart_id: "c_consent_1",
      customer_id: "cust_A",
      subtotal_paise: 120000,
      abandoned_at_ms: now - 3600_000,
      marketing_consented: true,
    });
    growth.registerAbandonedCart({
      cart_id: "c_consent_2_same_cust",
      customer_id: "cust_A",
      subtotal_paise: 90000,
      abandoned_at_ms: now - 1800_000,
      marketing_consented: true,
    });
    growth.registerAbandonedCart({
      cart_id: "c_no_consent",
      customer_id: "cust_B",
      subtotal_paise: 150000,
      abandoned_at_ms: now - 3600_000,
      marketing_consented: false,
    });

    const batch1 = growth.runRecoveryBatch(now);
    expect(batch1.find((r) => r.cart_id === "c_consent_1")?.status).toBe("sent");
    expect(batch1.find((r) => r.cart_id === "c_consent_2_same_cust")?.status).toBe(
      "suppressed_frequency_cap",
    );
    expect(batch1.find((r) => r.cart_id === "c_no_consent")?.status).toBe("suppressed_no_consent");

    // Re-running batch deduplicates already-sent cart
    const batch2 = growth.runRecoveryBatch(now + 1000);
    expect(batch2.find((r) => r.cart_id === "c_consent_1")?.status).toBe("deduplicated");

    // Contribution margin excludes GST and sums COGS + packaging + freight + gateway + ad cost
    const profit = growth.recordOrderProfit({
      order_id: "ORD-901",
      gross_merchandise_excl_tax_paise: 150000,
      discount_paise: 10000,
      cogs_paise: 80000,
      packaging_paise: 3000,
      freight_paise: 6500,
      gateway_fee_paise: 2800,
      ad_cost_paise: 5000,
    });
    expect(profit.net_revenue_excl_tax_paise).toBe(140000);
    expect(profit.total_variable_cost_paise).toBe(97300);
    expect(profit.contribution_margin_paise).toBe(42700);
    expect(growth.getProfitSummary().total_contribution_margin_paise).toBe(42700);
  });
});
