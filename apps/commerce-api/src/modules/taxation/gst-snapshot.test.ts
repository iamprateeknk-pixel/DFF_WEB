import { describe, expect, it } from "vitest";
import { buildGstInvoiceSnapshot } from "./gst-snapshot.js";

describe("GST Invoice Snapshot (ADR-0003)", () => {
  it("computes intra-state CGST/SGST accurately in integer paise (tax-inclusive)", () => {
    const snapshot = buildGstInvoiceSnapshot("RJ", "RJ", [
      {
        sku: "DFF-ALM-500G",
        hsn_code: "08021200",
        quantity: 2,
        unit_price_paise: 52500, // ₹525.00 inclusive of 5% GST
        discount_paise: 5000, // ₹50.00 discount -> ₹1000.00 net
        gst_rate_bps: 500,
        price_includes_tax: true,
      },
    ]);

    expect(snapshot.supply_type).toBe("intra_state");
    expect(snapshot.grand_total_paise).toBe(100000);
    expect(snapshot.igst_total_paise).toBe(0);
    expect(snapshot.cgst_total_paise + snapshot.sgst_total_paise).toBe(snapshot.tax_total_paise);
    expect(snapshot.taxable_total_paise + snapshot.tax_total_paise).toBe(100000);
  });

  it("computes inter-state IGST accurately in integer paise (tax-exclusive)", () => {
    const snapshot = buildGstInvoiceSnapshot("RJ", "MH", [
      {
        sku: "DFF-GIFT-BOX-1",
        hsn_code: "20081910",
        quantity: 1,
        unit_price_paise: 100000, // ₹1000.00 exclusive of 12% GST
        discount_paise: 0,
        gst_rate_bps: 1200,
        price_includes_tax: false,
      },
    ]);

    expect(snapshot.supply_type).toBe("inter_state");
    expect(snapshot.cgst_total_paise).toBe(0);
    expect(snapshot.sgst_total_paise).toBe(0);
    expect(snapshot.igst_total_paise).toBe(12000);
    expect(snapshot.grand_total_paise).toBe(112000);
  });
});
