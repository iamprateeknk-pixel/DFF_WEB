import { describe, expect, it } from "vitest";
import type { CourierPolicyRule } from "@dff/contracts";
import { WarehouseFulfillmentService } from "./warehouse-service.js";
import { FinancialDocumentService } from "../taxation/financial-document-service.js";

describe("Phase 5 Warehouse Fulfillment (T08) & Immutable GST Documents (T13)", () => {
  it("enforces SKU/FEFO scans, QC gate, disabled courier block, handover separation, and return quarantine (T08)", () => {
    const wh = new WarehouseFulfillmentService();
    const task = wh.createTask({
      order_id: "ord_101",
      location_id: "loc_jaipur_hq",
      expected_sku: "DFF-MAMRA-500G",
      expected_qty: 1,
    });

    // Wrong SKU rejected
    expect(
      wh.scanPick({
        fulfillment_id: task.fulfillment_id,
        scanned_sku: "DFF-KAJU-250G",
        lot_id: "LOT-2026-01",
        lot_expiry_iso: "2027-05-01T00:00:00Z",
        now_iso: "2026-12-15T00:00:00Z",
      }),
    ).toEqual({ ok: false, code: "WRONG_SKU" });

    // Expired lot rejected (FEFO)
    expect(
      wh.scanPick({
        fulfillment_id: task.fulfillment_id,
        scanned_sku: "DFF-MAMRA-500G",
        lot_id: "LOT-OLD",
        lot_expiry_iso: "2026-12-01T00:00:00Z",
        now_iso: "2026-12-15T00:00:00Z",
      }),
    ).toEqual({ ok: false, code: "EXPIRED_LOT" });

    // Valid pick + pack
    expect(
      wh.scanPick({
        fulfillment_id: task.fulfillment_id,
        scanned_sku: "DFF-MAMRA-500G",
        lot_id: "LOT-FRESH",
        lot_expiry_iso: "2027-06-01T00:00:00Z",
        now_iso: "2026-12-15T00:00:00Z",
      }),
    ).toEqual({ ok: true });

    expect(
      wh.packAndWeigh({
        fulfillment_id: task.fulfillment_id,
        scanned_sku: "DFF-MAMRA-500G",
        gross_weight_g: 565,
      }),
    ).toEqual({ ok: true });

    const policies: CourierPolicyRule[] = [
      {
        provider: "shiprocket",
        provider_service_id: "sr_disabled",
        service_name: "Disabled",
        enabled: false,
        priority: 1,
        cod_allowed: true,
        max_weight_g: 5000,
        max_freight_paise: 15000,
        excluded_states: [],
        excluded_pins: [],
        version: 2,
      },
      {
        provider: "shiprocket",
        provider_service_id: "sr_delhivery",
        service_name: "Delhivery",
        enabled: true,
        priority: 2,
        cod_allowed: true,
        max_weight_g: 5000,
        max_freight_paise: 15000,
        excluded_states: [],
        excluded_pins: [],
        version: 2,
      },
    ];

    // Dispatch blocked before QC pass
    expect(
      wh.assignAwb({
        fulfillment_id: task.fulfillment_id,
        courier_service_id: "sr_delhivery",
        awb_number: "AWB123",
        policies,
      }),
    ).toEqual({ ok: false, code: "QC_REQUIRED" });

    expect(wh.recordQcPass(task.fulfillment_id)).toBe(true);

    // Disabled courier rejected at dispatch (T05)
    expect(
      wh.assignAwb({
        fulfillment_id: task.fulfillment_id,
        courier_service_id: "sr_disabled",
        awb_number: "AWB123",
        policies,
      }),
    ).toEqual({ ok: false, code: "COURIER_DISABLED_OR_INELIGIBLE" });

    // Eligible AWB assigned — NOT marked shipped/handed_over yet!
    const assigned = wh.assignAwb({
      fulfillment_id: task.fulfillment_id,
      courier_service_id: "sr_delhivery",
      awb_number: "AWB999",
      policies,
    });
    expect(assigned.ok).toBe(true);
    if (assigned.ok) {
      expect(assigned.record.fulfillment_status).toBe("ready");
      expect(assigned.record.parcel_status).toBe("awb_assigned");
    }

    // Handover transitions to handed_over / picked_up
    expect(wh.confirmManifestHandover(task.fulfillment_id)).toBe(true);
    expect(wh.getFulfillment(task.fulfillment_id)?.fulfillment_status).toBe("handed_over");

    // Food return always quarantined, never auto-restocked
    const ret = wh.receiveFoodReturn({ order_id: "ord_101", sku: "DFF-MAMRA-500G", quantity: 1 });
    expect(ret.status).toBe("quarantined");
    expect(ret.auto_restocked).toBe(false);
  });

  it("issues immutable GST invoices and reconciles credit notes without over-refunding (T13)", () => {
    const fin = new FinancialDocumentService();
    const inv = fin.issueGstInvoice({
      order_id: "ord_101",
      fiscal_year: "FY26-27",
      seller_state_code: "RJ",
      buyer_state_code: "RJ",
      lines: [
        {
          sku: "DFF-MAMRA-500G",
          hsn_code: "08021200",
          quantity: 1,
          unit_price_paise: 100000,
          discount_paise: 0,
          gst_rate_bps: 500,
          price_includes_tax: true,
        },
      ],
    });

    expect(inv.invoice_number).toBe("DFF/2627/00001");
    expect(inv.invoice_number.length).toBeLessThanOrEqual(16);
    expect(Object.isFrozen(inv)).toBe(true);

    // Partial refund ₹400 succeeds
    const cn1 = fin.issueCreditNote({
      invoice_id: inv.id,
      refund_amount_paise: 40000,
      reason: "Damaged outer seal",
      approved_by: "staff_owner_1",
    });
    expect(cn1.ok).toBe(true);
    if (cn1.ok) {
      expect(cn1.credit_note.credit_note_number).toBe("DFFC/2627/00001");
      expect(cn1.credit_note.credit_note_number.length).toBeLessThanOrEqual(16);
    }
    expect(fin.getNetReceivablePaise(inv.id)).toBe(60000);

    // Attempt to refund ₹700 more (> remaining ₹600) blocked
    const cnOver = fin.issueCreditNote({
      invoice_id: inv.id,
      refund_amount_paise: 70000,
      reason: "Duplicate refund attempt",
      approved_by: "staff_owner_1",
    });
    expect(cnOver).toEqual({ ok: false, code: "REFUND_EXCEEDS_INVOICE_TOTAL" });
  });
});
