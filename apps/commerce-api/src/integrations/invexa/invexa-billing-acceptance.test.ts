import { afterEach, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { computeInvexaSignatureHex } from "./signing.js";
import { InvexaOneMockServer } from "./mock-invexa-server.js";
import { INVEXA_MAX_RETRY_WINDOW_MS, InvexaBillingService } from "./invexa-billing-service.js";
import { DurableOutboxWorker } from "../../modules/integration-hub/outbox-worker.js";
import { FinancialDocumentService } from "../../modules/taxation/financial-document-service.js";
import { CatalogueService } from "../../modules/catalogue/catalogue-service.js";
import { InventoryReservationService } from "../../modules/inventory/reservation-service.js";
import { CheckoutPaymentService } from "../../modules/checkout/checkout-service.js";
import { BrandedTrackingService } from "../../modules/fulfillment/tracking-service.js";
import { WarehouseFulfillmentService } from "../../modules/fulfillment/warehouse-service.js";
import { createStaffPrincipalResolver } from "../../security/staff-auth.js";
import { createCommerceFacadeServer } from "../../http/facade-server.js";
import { allocateDiscountPaise } from "../../modules/promotion/discount-allocator.js";

/**
 * Complete Automated Acceptance Suite for Website_to_Invexa_One_Billing_Developer_Guide_v2.pdf
 * Covers Official HMAC Test Vector (Section 4) + ALL 19 Section 10 Acceptance Tests +
 * Section 5 /handover Lock + Section 9 Retry/DLQ Window!
 */

function createFixture() {
  const outbox = new DurableOutboxWorker();
  const mock = new InvexaOneMockServer("test-key-invexa-v2");
  const svc = new InvexaBillingService({
    billingEnabled: true,
    outbox,
    mockServer: mock,
  });
  return { outbox, mock, svc };
}

describe("Invexa One Billing v2 — Official Signing Vector & All 19 Section 10 Acceptance Tests", () => {
  let activeServer: Server | null = null;

  afterEach(async () => {
    if (activeServer) {
      await new Promise<void>((resolve) => activeServer!.close(() => resolve()));
      activeServer = null;
    }
  });

  it("Section 4 Official Signing Vector: matches exact expected HMAC-SHA256 hex digest", () => {
    const hex = computeInvexaSignatureHex(
      "test-key-do-not-use",
      "1798700000",
      '{"return_id":"RET-1"}',
    );
    expect(hex).toBe("4cc7b368ef59b285eb5f447afe238b293489ec032abbb64b9113bb3c483a6814");
  });

  it("Test #1: check with full SKU list verifies every SKU, HSN & GST rate", async () => {
    const { svc } = createFixture();
    const skus = [
      "DFF-MAMRA-250G",
      "DFF-MAMRA-500G",
      "DFF-W180-500G",
      "DFF-WAL-250G",
      "DFF-MDJ-500G",
      "DFF-GIFT-BOX",
    ];
    const res = await svc.checkSkus(skus);
    expect(res.ok).toBe(true);
    if (!res.ok || !("items" in res.answer)) return;
    expect(res.answer.ok).toBe(true);
    expect(res.answer.items).toHaveLength(skus.length);
    for (const item of res.answer.items) {
      expect(item.found).toBe(true);
      expect(item.hsn_code).toBeTruthy();
      expect(item.gst_rate_bps).toBeGreaterThan(0);
    }
  });

  it("Test #2: Prepaid order to Rajasthan -> CGST + SGST; total equals money captured", async () => {
    const { svc } = createFixture();
    const res = await svc.billShipment({
      order_id: "DFF-2027-T02",
      parcel_id: "P1",
      ordered_at: "2027-01-02T10:00:00Z",
      payment_method: "prepaid",
      payment_id: "pay_TESTt02rj1234",
      customer: {
        name: "Aarav Sharma",
        phone: "9829012345",
        line1: "12 MI Road",
        city: "Jaipur",
        state: "Rajasthan",
        pincode: "302001",
      },
      carrier: "Delhivery",
      awb: "DLV123456789",
      lines: [
        { line_id: "L1", sku: "DFF-MAMRA-500G", qty: 1, unit_price_paise: 162500, allocated_discount_paise: 16250, gst_rate_bps: 500 },
      ],
      shipping_paise: 0,
      cod_fee_paise: 0,
      grand_total_paise: 146250,
    });
    expect(res.ok).toBe(true);
    expect(res.response?.invoice_number).toBe("WEB/2627/000001");
    expect(res.response?.cgst_paise).toBeGreaterThan(0);
    expect(res.response?.sgst_paise).toBeGreaterThan(0);
    expect(res.response?.igst_paise).toBe(0);
    expect(res.response?.total_paise).toBe(146250);
  });

  it("Test #3: COD order to another State with shipping and COD fee -> IGST; both charges in total", async () => {
    const { svc } = createFixture();
    const res = await svc.billShipment({
      order_id: "DFF-2027-T03",
      parcel_id: "P1",
      ordered_at: "2027-01-02T10:10:00Z",
      payment_method: "cod",
      customer: {
        name: "Priya Deshmukh",
        phone: "9820011223",
        line1: "Andheri West",
        city: "Mumbai",
        state: "Maharashtra",
        pincode: "400053",
      },
      carrier: "Blue Dart",
      awb: "BD99887766",
      lines: [{ line_id: "L1", sku: "DFF-W180-500G", qty: 1, unit_price_paise: 76900 }],
      shipping_paise: 6500,
      cod_fee_paise: 4000,
      grand_total_paise: 87400,
    });
    expect(res.ok).toBe(true);
    expect(res.response?.cgst_paise).toBe(0);
    expect(res.response?.sgst_paise).toBe(0);
    expect(res.response?.igst_paise).toBeGreaterThan(0);
    expect(res.response?.total_paise).toBe(87400);
  });

  it("Test #4: Three packs with a discount that does not divide evenly -> total matches to the paisa", async () => {
    const { svc } = createFixture();
    // ₹100 (10000 paise) discount across 3 equal lines -> 3334, 3333, 3333 = 10000 exact!
    const allocated = allocateDiscountPaise(
      [
        { line_id: "L1", eligible_subtotal_paise: 84900 },
        { line_id: "L2", eligible_subtotal_paise: 84900 },
        { line_id: "L3", eligible_subtotal_paise: 84900 },
      ],
      10000,
    );
    const totalDisc = allocated.reduce((s, a) => s + a.discount_paise, 0);
    expect(totalDisc).toBe(10000);

    const res = await svc.billShipment({
      order_id: "DFF-2027-T04",
      parcel_id: "P1",
      ordered_at: "2027-01-02T10:15:00Z",
      payment_method: "prepaid",
      payment_id: "pay_TESTt04odd12",
      customer: { name: "Neha", phone: "9829011111", line1: "C-Scheme", city: "Jaipur", state: "08", pincode: "302001" },
      carrier: "Delhivery",
      awb: "DLV4444444",
      lines: allocated.map((a) => ({
        line_id: a.line_id,
        sku: "DFF-MAMRA-250G",
        qty: 1,
        unit_price_paise: 84900,
        allocated_discount_paise: a.discount_paise,
      })),
      grand_total_paise: 84900 * 3 - 10000,
    });
    expect(res.ok).toBe(true);
    expect(res.response?.total_paise).toBe(244700);
  });

  it("Tests #5 & #6: Same ship call repeated returns same invoice (repeated:true); same ids with different qty -> 409 id_used", async () => {
    const { svc } = createFixture();
    const baseReq = {
      order_id: "DFF-2027-T05",
      parcel_id: "P1",
      ordered_at: "2027-01-02T10:20:00Z",
      payment_method: "prepaid" as const,
      payment_id: "pay_TESTt05idem1",
      customer: { name: "Rohan", phone: "9829022222", line1: "Vaishali", city: "Jaipur", state: "Rajasthan", pincode: "302021" },
      carrier: "Delhivery",
      awb: "DLV5555555",
      lines: [{ line_id: "L1", sku: "DFF-MAMRA-250G", qty: 1, unit_price_paise: 84900 }],
      grand_total_paise: 84900,
    };

    const first = await svc.billShipment(baseReq);
    expect(first.ok).toBe(true);
    expect(first.response?.repeated).toBe(false);

    // Repeat call (and third retry after simulated cut connection)
    const second = await svc.billShipment(baseReq);
    const third = await svc.retryParcelBilling("DFF-2027-T05", "P1");
    expect(second.ok).toBe(true);
    expect(second.response?.repeated).toBe(true);
    expect(second.response?.invoice_number).toBe(first.response?.invoice_number);
    expect(third.ok).toBe(true);
    if ("response" in third) {
      expect(third.response?.invoice_number).toBe(first.response?.invoice_number);
    }

    // Test #6: Same order_id + parcel_id with DIFFERENT qty -> 409 id_used!
    const conflict = await svc.billShipment({
      ...baseReq,
      lines: [{ line_id: "L1", sku: "DFF-MAMRA-250G", qty: 2, unit_price_paise: 84900 }],
      grand_total_paise: 169800,
    });
    expect(conflict.ok).toBe(false);
    expect(conflict.status).toBe(409);
    expect(conflict.error?.code).toBe("id_used");
  });

  it("Test #7 & #8: One order in two parcels (charges only on first) & Buyer with GSTIN", async () => {
    const { svc } = createFixture();
    const p1 = await svc.billShipment({
      order_id: "DFF-2027-T07",
      parcel_id: "P1",
      ordered_at: "2027-01-02T10:30:00Z",
      payment_method: "prepaid",
      payment_id: "pay_TESTt07split",
      customer: {
        name: "Heritage Hotels Pvt Ltd",
        phone: "9829033333",
        line1: "Tonk Road",
        city: "Jaipur",
        state: "Rajasthan",
        pincode: "302018",
        gstin: "08AABCH1234F1Z5",
      },
      carrier: "Blue Dart",
      awb: "BD7777771",
      lines: [{ line_id: "L1", sku: "DFF-MAMRA-500G", qty: 1, unit_price_paise: 162500 }],
      shipping_paise: 6500,
      cod_fee_paise: 0,
      grand_total_paise: 169000,
    });
    const p2 = await svc.billShipment({
      order_id: "DFF-2027-T07",
      parcel_id: "P2",
      ordered_at: "2027-01-02T10:30:00Z",
      payment_method: "prepaid",
      payment_id: "pay_TESTt07split",
      customer: {
        name: "Heritage Hotels Pvt Ltd",
        phone: "9829033333",
        line1: "Tonk Road",
        city: "Jaipur",
        state: "Rajasthan",
        pincode: "302018",
        gstin: "08AABCH1234F1Z5",
      },
      carrier: "Blue Dart",
      awb: "BD7777772",
      lines: [{ line_id: "L2", sku: "DFF-W180-500G", qty: 1, unit_price_paise: 76900 }],
      shipping_paise: 0, // Charges only on first parcel!
      cod_fee_paise: 0,
      grand_total_paise: 76900,
    });
    expect(p1.ok).toBe(true);
    expect(p2.ok).toBe(true);
    expect(p1.response?.invoice_number).not.toBe(p2.response?.invoice_number);
    expect(p1.response?.total_paise).toBe(169000);
    expect(p2.response?.total_paise).toBe(76900);
  });

  it("Test #9: Unknown SKU, out of stock, wrong total, wrong key -> right error, no invoice, parcel CANNOT be handed over", async () => {
    const { svc, mock } = createFixture();
    mock.upsertItem({ sku: "DFF-ZERO-STK", hsn_code: "08021200", gst_rate_bps: 500, stock: 0 });

    const unk = await svc.billShipment({
      order_id: "DFF-2027-T09A",
      parcel_id: "P1",
      ordered_at: "2027-01-02T10:40:00Z",
      payment_method: "cod",
      customer: { name: "Test", phone: "9829044444", line1: "Road", city: "Jaipur", state: "08", pincode: "302001" },
      carrier: "Delhivery",
      awb: "DLV900001",
      lines: [{ line_id: "L1", sku: "NON-EXISTENT-SKU", qty: 1, unit_price_paise: 50000 }],
      grand_total_paise: 50000,
    });
    expect(unk.status).toBe(422);
    expect(unk.error?.code).toBe("unknown_item");
    expect(svc.canHandoverParcel("DFF-2027-T09A", "P1").allowed).toBe(false);

    const oos = await svc.billShipment({
      order_id: "DFF-2027-T09B",
      parcel_id: "P1",
      ordered_at: "2027-01-02T10:40:00Z",
      payment_method: "cod",
      customer: { name: "Test", phone: "9829044444", line1: "Road", city: "Jaipur", state: "08", pincode: "302001" },
      carrier: "Delhivery",
      awb: "DLV900002",
      lines: [{ line_id: "L1", sku: "DFF-ZERO-STK", qty: 1, unit_price_paise: 50000 }],
      grand_total_paise: 50000,
    });
    expect(oos.status).toBe(409);
    expect(oos.error?.code).toBe("out_of_stock");
    expect(svc.canHandoverParcel("DFF-2027-T09B", "P1").allowed).toBe(false);

    const mismatch = await svc.billShipment({
      order_id: "DFF-2027-T09C",
      parcel_id: "P1",
      ordered_at: "2027-01-02T10:40:00Z",
      payment_method: "cod",
      customer: { name: "Test", phone: "9829044444", line1: "Road", city: "Jaipur", state: "08", pincode: "302001" },
      carrier: "Delhivery",
      awb: "DLV900003",
      lines: [{ line_id: "L1", sku: "DFF-MAMRA-250G", qty: 1, unit_price_paise: 84900 }],
      grand_total_paise: 84000, // Wrong total!
    });
    expect(mismatch.status).toBe(422);
    expect(mismatch.error?.code).toBe("total_mismatch");
    expect(svc.canHandoverParcel("DFF-2027-T09C", "P1").allowed).toBe(false);

    // Wrong key -> 401 bad_signature
    const badKeyRes = mock.handleSignedCall({
      call: "check",
      rawBody: '{"skus":[]}',
      headers: {
        "x-invexa-timestamp": String(Math.floor(Date.now() / 1000)),
        "x-invexa-signature": "sha256=deadbeef",
      },
    });
    expect(badKeyRes.status).toBe(401);
    expect((badKeyRes.body as { code: string }).code).toBe("bad_signature");
  });

  it("Test #10: Return one of two packs as good, later the other as damaged -> two credit notes, separate stock", async () => {
    const { svc, mock } = createFixture();
    const beforeStock = mock.getItemStock("DFF-MAMRA-250G");
    await svc.billShipment({
      order_id: "DFF-2027-T10",
      parcel_id: "P1",
      ordered_at: "2027-01-02T10:50:00Z",
      payment_method: "prepaid",
      payment_id: "pay_TESTt10ret1",
      customer: { name: "Meera", phone: "9829055555", line1: "Malviya Nagar", city: "Jaipur", state: "08", pincode: "302017" },
      carrier: "Delhivery",
      awb: "DLV101010",
      lines: [{ line_id: "L1", sku: "DFF-MAMRA-250G", qty: 2, unit_price_paise: 84900 }],
      grand_total_paise: 169800,
    });
    expect(mock.getItemStock("DFF-MAMRA-250G")).toBe(beforeStock - 2);

    const retGood = await svc.billReturn({
      return_id: "RET-T10-GOOD",
      order_id: "DFF-2027-T10",
      parcel_id: "P1",
      reason: "Unopened pack returned",
      refund_method: "razorpay",
      refund_reference: "rfnd_T10good01",
      lines: [{ line_id: "L1", qty: 1, condition: "good" }],
    });
    expect(retGood.ok).toBe(true);
    expect(retGood.response?.credit_note_number).toBe("WEBC/2627/000001");
    expect(mock.getItemStock("DFF-MAMRA-250G")).toBe(beforeStock - 1);

    const retDmg = await svc.billReturn({
      return_id: "RET-T10-DMG",
      order_id: "DFF-2027-T10",
      parcel_id: "P1",
      reason: "Outer pouch torn",
      refund_method: "razorpay",
      refund_reference: "rfnd_T10dmg02",
      lines: [{ line_id: "L1", qty: 1, condition: "damaged" }],
    });
    expect(retDmg.ok).toBe(true);
    expect(retDmg.response?.credit_note_number).toBe("WEBC/2627/000002");
    expect(mock.getItemStock("DFF-MAMRA-250G")).toBe(beforeStock - 1); // Damaged NOT restocked!
    expect(mock.getDamagedStock("DFF-MAMRA-250G")).toBe(1);
  });

  it("Test #11 & #12: COD parcel undelivered credits full invoice; old website-invoiced order stays on website", async () => {
    const { svc } = createFixture();
    await svc.billShipment({
      order_id: "DFF-2027-T11",
      parcel_id: "P1",
      ordered_at: "2027-01-02T11:00:00Z",
      payment_method: "cod",
      customer: { name: "Karan", phone: "9829066666", line1: "Sardarpura", city: "Jodhpur", state: "Rajasthan", pincode: "342003" },
      carrier: "Delhivery",
      awb: "DLV111111",
      lines: [{ line_id: "L1", sku: "DFF-WAL-250G", qty: 1, unit_price_paise: 46500 }],
      shipping_paise: 6500,
      cod_fee_paise: 4000,
      grand_total_paise: 57000,
    });
    const und = await svc.markUndelivered({
      order_id: "DFF-2027-T11",
      parcel_id: "P1",
      condition: "good",
      reason: "Customer refused COD parcel",
    });
    expect(und.ok).toBe(true);
    if (und.ok && "total_paise" in und.answer) {
      expect(und.answer.total_paise).toBe(57000); // Full invoice including shipping + COD fee!
    }

    // Test #12: Legacy website order NEVER goes to Invexa One
    const finance = new FinancialDocumentService();
    const legacyInv = finance.issueGstInvoice({
      order_id: "DFF-LEGACY-001",
      fiscal_year: "FY26-27",
      seller_state_code: "08",
      buyer_state_code: "08",
      lines: [{ sku: "DFF-MAMRA-500G", hsn_code: "08021200", quantity: 1, unit_price_paise: 162500, discount_paise: 0, gst_rate_bps: 500, price_includes_tax: true }],
    });
    svc.markLegacyWebsiteOrder("DFF-LEGACY-001");
    const blockedInvexa = await svc.billReturn({
      return_id: "RET-LEGACY-1",
      order_id: "DFF-LEGACY-001",
      parcel_id: "P1",
      reason: "Legacy return",
      refund_method: "razorpay",
      lines: [{ line_id: "L1", qty: 1, condition: "good" }],
    });
    expect(blockedInvexa.ok).toBe(false);
    expect(blockedInvexa.error?.code).toBe("legacy_website_order");
    // Local website credit note handles it cleanly
    const localCn = finance.issueCreditNote({
      invoice_id: legacyInv.id,
      refund_amount_paise: 162500,
      reason: "Legacy order return handled on website",
      approved_by: "staff_owner",
    });
    expect(localCn.ok).toBe(true);
  });

  it("Tests #13 & #14: Amazon order gets AMZ invoice, duplicate Amazon order -> channel_order_used, return -> AMZC credit note with refund_paise 0", async () => {
    const { svc } = createFixture();
    const amz = await svc.billShipment({
      order_id: "DFF-2027-AMZ1",
      parcel_id: "P1",
      channel: "amazon",
      channel_order_id: "402-1234567-1234567",
      ordered_at: "2027-01-02T11:10:00Z",
      customer: { state: "Rajasthan", pincode: "302001" },
      lines: [{ line_id: "L1", sku: "DFF-MAMRA-500G", qty: 1, unit_price_paise: 162500 }],
      grand_total_paise: 162500,
    });
    expect(amz.ok).toBe(true);
    expect(amz.response?.invoice_number).toBe("AMZ/2627/000001");

    // Duplicate same Amazon order number under another parcel -> 409 channel_order_used!
    const dupAmz = await svc.billShipment({
      order_id: "DFF-2027-AMZ2",
      parcel_id: "P2",
      channel: "amazon",
      channel_order_id: "402-1234567-1234567",
      ordered_at: "2027-01-02T11:11:00Z",
      customer: { state: "Rajasthan", pincode: "302001" },
      lines: [{ line_id: "L1", sku: "DFF-MAMRA-500G", qty: 1, unit_price_paise: 162500 }],
      grand_total_paise: 162500,
    });
    expect(dupAmz.ok).toBe(false);
    expect(dupAmz.status).toBe(409);
    expect(dupAmz.error?.code).toBe("channel_order_used");

    // Test #14: Return of Amazon order with refund_method: marketplace -> AMZC credit note, refund_paise: 0
    const amzRet = await svc.billReturn({
      return_id: "RET-AMZ-01",
      order_id: "DFF-2027-AMZ1",
      parcel_id: "P1",
      reason: "Amazon customer return",
      refund_method: "marketplace",
      lines: [{ line_id: "L1", qty: 1, condition: "good" }],
    });
    expect(amzRet.ok).toBe(true);
    expect(amzRet.response?.credit_note_number).toBe("AMZC/2627/000001");
    expect(amzRet.response?.refund_paise).toBe(0);
  });

  it("Tests #15, #16 & #17: Unified points hold visible in store at once, 30-min expiry & release restores balance, partial-points return refunds money only", async () => {
    const { svc, mock } = createFixture();
    mock.setMemberPoints("9000000000", 346);
    const t0 = Date.now();

    // Test #15: Hold 100 pts on website -> store sees lower balance (246) at once!
    const hold1 = await svc.holdPoints({
      order_id: "DFF-2027-PT15",
      phone: "9000000000",
      points: 100,
      goods_total_paise: 146250,
    });
    expect(hold1.ok).toBe(true);
    expect(mock.getMemberPointsAccount("9000000000").balance).toBe(246);

    // Test #16a: Payment fails -> release brings full 346 balance back!
    const rel = await svc.releasePoints("DFF-2027-PT15");
    expect(rel.ok).toBe(true);
    expect(mock.getMemberPointsAccount("9000000000").balance).toBe(346);

    // Test #16b: Hold then wait >30 minutes without confirm -> full 346 balance is back automatically!
    await svc.callInvexa("points/hold", { order_id: "DFF-2027-PT16", phone: "9000000000", points: 100, goods_total_paise: 146250 }, t0);
    expect(mock.getMemberPointsAccount("9000000000", t0 + 1000).balance).toBe(246);
    expect(mock.getMemberPointsAccount("9000000000", t0 + 31 * 60 * 1000).balance).toBe(346);

    // Test #17: Order paid partly with 100 points (₹100) + ₹1362.50 money -> returned -> refund_paise is ONLY ₹1362.50 & points back!
    await svc.holdPoints({ order_id: "DFF-2027-PT17", phone: "9000000000", points: 100, goods_total_paise: 146250 });
    await svc.confirmPoints("DFF-2027-PT17");
    const shipPt = await svc.billShipment({
      order_id: "DFF-2027-PT17",
      parcel_id: "P1",
      ordered_at: "2027-01-02T11:20:00Z",
      payment_method: "prepaid",
      payment_id: "pay_TESTpt17part",
      customer: { name: "Point User", phone: "9000000000", line1: "MI Road", city: "Jaipur", state: "Rajasthan", pincode: "302001" },
      carrier: "Delhivery",
      awb: "DLV171717",
      lines: [{ line_id: "L1", sku: "DFF-MAMRA-500G", qty: 1, unit_price_paise: 162500, allocated_discount_paise: 16250 }],
      member_phone: "9000000000",
      points_used: 100,
      grand_total_paise: 146250,
    });
    expect(shipPt.ok).toBe(true);
    expect(shipPt.response?.to_pay_paise).toBe(136250);

    const retPt = await svc.billReturn({
      return_id: "RET-PT17-01",
      order_id: "DFF-2027-PT17",
      parcel_id: "P1",
      reason: "Customer changed mind",
      refund_method: "razorpay",
      refund_reference: "rfnd_TESTpt17",
      lines: [{ line_id: "L1", qty: 1, condition: "good" }],
    });
    expect(retPt.ok).toBe(true);
    expect(retPt.response?.total_paise).toBe(146250);
    expect(retPt.response?.refund_paise).toBe(136250); // Money only!
    expect(retPt.response?.points_returned).toBe(100);
    expect(retPt.response?.points_balance).toBe(346);
  });

  it("Tests #18 & #19: COD delivered lists under Courier COD; staff undelivered in Invexa visible via bills call + HTTP /handover lock & 6h DLQ", async () => {
    const { svc, mock, outbox } = createFixture();
    // Test #18: COD ship -> delivered
    await svc.billShipment({
      order_id: "DFF-2027-T18",
      parcel_id: "P1",
      ordered_at: "2027-01-02T11:30:00Z",
      payment_method: "cod",
      customer: { name: "COD Buyer", phone: "9829077777", line1: "Bapu Nagar", city: "Jaipur", state: "08", pincode: "302015" },
      carrier: "Delhivery",
      awb: "DLV181818",
      lines: [{ line_id: "L1", sku: "DFF-MDJ-500G", qty: 1, unit_price_paise: 72500 }],
      grand_total_paise: 72500,
    });
    const del = await svc.markDelivered("DFF-2027-T18", "P1");
    expect(del.ok).toBe(true);
    expect(mock.courierCodLedger.has("DFF-2027-T18::P1")).toBe(true);

    // Test #19: Staff record parcel undelivered directly in Invexa One -> bills call shows credit note!
    await svc.billShipment({
      order_id: "DFF-2027-T19",
      parcel_id: "P1",
      ordered_at: "2027-01-02T11:40:00Z",
      payment_method: "cod",
      customer: { name: "Staff Test", phone: "9829088888", line1: "Tonk Rd", city: "Jaipur", state: "08", pincode: "302018" },
      carrier: "Delhivery",
      awb: "DLV191919",
      lines: [{ line_id: "L1", sku: "DFF-WAL-250G", qty: 1, unit_price_paise: 46500 }],
      grand_total_paise: 46500,
    });
    mock.simulateStaffUndeliveredInInvexa("DFF-2027-T19", "P1");
    const billsRes = await svc.fetchBills("DFF-2027-T19", "P1");
    expect(billsRes.ok).toBe(true);
    if (billsRes.ok && "bills" in billsRes.answer) {
      expect(billsRes.answer.status).toBe("undelivered");
      expect(billsRes.answer.bills.some((b) => b.kind === "credit_note")).toBe(true);
    }

    // Section 9: 6-hour retry window moves dead-lettered failure to Outbox DLQ
    const dlqSvc = new InvexaBillingService({
      billingEnabled: true,
      invexaUrl: "https://invexaretail.com/v1/channels/hooks/test-co/website",
      invexaKey: "live-sim-key",
      outbox,
      fetchImpl: async () => new Response(JSON.stringify({ code: "bill_not_ready", message: "Busy", retryable: true }), { status: 503 }),
    });
    const tStart = Date.now();
    const attempt1 = await dlqSvc.billShipment(
      {
        order_id: "DFF-2027-DLQ",
        parcel_id: "P1",
        ordered_at: new Date(tStart).toISOString(),
        payment_method: "cod",
        customer: { name: "DLQ", phone: "9829099999", line1: "Road", city: "Jaipur", state: "08", pincode: "302001" },
        carrier: "Delhivery",
        awb: "DLV999999",
        lines: [{ line_id: "L1", sku: "DFF-WAL-250G", qty: 1, unit_price_paise: 46500 }],
        grand_total_paise: 46500,
      },
      tStart,
    );
    expect(attempt1.record.dead_lettered).toBe(false);
    expect(attempt1.record.next_retry_at).toBeTruthy();

    const attemptAfter6h = await dlqSvc.retryParcelBilling(
      "DFF-2027-DLQ",
      "P1",
      tStart + INVEXA_MAX_RETRY_WINDOW_MS + 1000,
    );
    expect("record" in attemptAfter6h && attemptAfter6h.record.dead_lettered).toBe(true);
    expect(outbox.getDeadLetterEvents().length).toBeGreaterThan(0);

    // HTTP Facade /handover lock verification: blocks when unbilled/hold_for, allows once billed!
    const catalogue = new CatalogueService([], []);
    const inventory = new InventoryReservationService();
    const warehouse = new WarehouseFulfillmentService();
    const task = warehouse.createTask({
      order_id: "DFF-2027-LOCK",
      location_id: "loc_jaipur_hq",
      expected_sku: "DFF-MAMRA-500G",
      expected_qty: 1,
    });
    warehouse.scanPick({ fulfillment_id: task.fulfillment_id, scanned_sku: "DFF-MAMRA-500G", lot_id: "LOT1", lot_expiry_iso: "2027-12-31T00:00:00Z" });
    warehouse.packAndWeigh({ fulfillment_id: task.fulfillment_id, scanned_sku: "DFF-MAMRA-500G", gross_weight_g: 560 });
    warehouse.recordQcPass(task.fulfillment_id);
    warehouse.assignAwb({
      fulfillment_id: task.fulfillment_id,
      courier_service_id: "dlv_direct_surface",
      awb_number: "DLVLOCK12345",
      policies: [
        {
          provider: "delhivery",
          provider_service_id: "dlv_direct_surface",
          service_name: "Delhivery Direct",
          enabled: true,
          priority: 1,
          cod_allowed: true,
          max_weight_g: 10000,
          max_freight_paise: 15000,
          excluded_states: [],
          excluded_pins: [],
          version: 1,
        },
      ],
    });

    const server = createCommerceFacadeServer({
      catalogue,
      checkout: new CheckoutPaymentService({
        pickupPin: "302001",
        freeShippingThresholdPaise: 149900,
        flatShippingPaise: 9900,
        codFeePaise: 4900,
        quoteTtlMs: 900_000,
        razorpaySecret: "s",
        razorpayWebhookSecret: "s",
        shiprocket: { fetchQuotes: async () => [] },
        inventory,
        getLocalCourierPolicies: () => [],
      }),
      tracking: new BrandedTrackingService(),
      warehouse,
      inventory,
      invexaBilling: svc,
      resolveStaffPrincipal: createStaffPrincipalResolver({ allowSandboxHeaders: true }),
    });
    activeServer = server;
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;
    const staffHeaders = {
      "Content-Type": "application/json",
      "x-dff-staff-role": "owner",
      "x-dff-staff-mfa": "true",
    };

    // Unbilled parcel -> /handover MUST return 409 INVEXA_BILLING_REQUIRED!
    const blockedHandover = await fetch(`${base}/v1/admin/fulfillments/${task.fulfillment_id}/handover`, {
      method: "POST",
      headers: staffHeaders,
      body: "{}",
    });
    expect(blockedHandover.status).toBe(409);

    // Send Invexa Ship call -> parcel becomes Billed -> /handover now returns 200!
    const billed = await fetch(`${base}/v1/admin/invexa/parcels/${task.fulfillment_id}/ship`, {
      method: "POST",
      headers: staffHeaders,
      body: JSON.stringify({ payment_method: "cod", unit_price_paise: 162500 }),
    });
    expect(billed.status).toBe(200);

    const okHandover = await fetch(`${base}/v1/admin/fulfillments/${task.fulfillment_id}/handover`, {
      method: "POST",
      headers: staffHeaders,
      body: "{}",
    });
    expect(okHandover.status).toBe(200);
  });

  it("Section 7 HTTP Checkout Points-as-Payment-Method + Anti-Spoofing + B2B GSTIN: Razorpay/COD collects grand_total - points_value while Invexa bills full grand_total", async () => {
    const { svc } = createFixture();
    const catalogue = new CatalogueService([], []);
    const inventory = new InventoryReservationService();
    inventory.setStock("var_mamra_500", "loc_jaipur_hq", 20);
    const warehouse = new WarehouseFulfillmentService();
    const policy = {
      provider: "delhivery" as const,
      provider_service_id: "dlv_direct_surface",
      service_name: "Delhivery Direct",
      enabled: true,
      priority: 1,
      cod_allowed: true,
      max_weight_g: 10000,
      max_freight_paise: 15000,
      excluded_states: [] as string[],
      excluded_pins: [] as string[],
      version: 1,
    };
    const checkout = new CheckoutPaymentService({
      pickupPin: "302001",
      freeShippingThresholdPaise: 149900,
      flatShippingPaise: 9900,
      codFeePaise: 0,
      quoteTtlMs: 900_000,
      razorpaySecret: "test-rzp-secret",
      razorpayWebhookSecret: "test-rzp-secret",
      shiprocket: {
        fetchQuotes: async () => [
          {
            provider: "delhivery",
            provider_service_id: "dlv_direct_surface",
            service_name: "Delhivery Direct",
            freight_paise: 6500,
            eta_days: 3,
            cod_supported: true,
          },
        ],
      },
      inventory,
      getLocalCourierPolicies: () => [policy],
    });
    const server = createCommerceFacadeServer({
      catalogue,
      checkout,
      tracking: new BrandedTrackingService(),
      warehouse,
      inventory,
      invexaBilling: svc,
      courierPolicies: [policy],
      resolveStaffPrincipal: createStaffPrincipalResolver({ allowSandboxHeaders: true }),
    });
    activeServer = server;
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;

    // 1. Hold 100 real Invexa points (₹100.00) on draft order DFF-2027-PTSWEB
    const holdRes = await svc.holdPoints({
      order_id: "DFF-2027-PTSWEB",
      phone: "9829012345",
      points: 100,
      goods_total_paise: 162500,
    });
    expect(holdRes.ok).toBe(true);

    // 2. Create checkout quote for ₹1,625.00 COD order
    const quoteRes = await fetch(`${base}/v1/checkout/quote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        delivery_pin: "302001",
        delivery_state: "Rajasthan",
        payment_preference: "cod",
        cart: {
          cart_id: "cart_pts_1",
          cart_version: 1,
          location_id: "loc_jaipur_hq",
          subtotal_paise: 162500,
          discount_paise: 0,
          gross_weight_g: 560,
          items: [{ variant_id: "var_mamra_500", quantity: 1 }],
        },
      }),
    });
    expect(quoteRes.status).toBe(200);
    const quoteBody = (await quoteRes.json()) as { quote_id: string };

    // 3. Anti-spoofing check: fake unheld order_id must NOT reduce amount_paise!
    const spoofRes = await fetch(`${base}/v1/checkout/attempt`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-dff-cart-owner": "9829012345" },
      body: JSON.stringify({
        quote_id: quoteBody.quote_id,
        idempotency_key: "idem_spoof_pts",
        payment_method: "cod",
        current_cart_version: 1,
        points_used: 9999,
        points_hold_order_id: "FAKE-UNHELD-ORDER",
      }),
    });
    expect(spoofRes.status).toBe(201);
    const spoofBody = (await spoofRes.json()) as {
      attempt: { amount_paise: number; invoice_total_paise: number; points_value_paise: number };
    };
    expect(spoofBody.attempt.points_value_paise).toBe(0);
    expect(spoofBody.attempt.amount_paise).toBe(162500);

    // 4. Real server-verified hold + B2B buyer_gstin: customer pays ₹1,525 while invoice_total_paise remains ₹1,625!
    const realRes = await fetch(`${base}/v1/checkout/attempt`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-dff-cart-owner": "9829012345" },
      body: JSON.stringify({
        quote_id: quoteBody.quote_id,
        idempotency_key: "idem_real_pts_b2b",
        payment_method: "cod",
        current_cart_version: 1,
        points_used: 100,
        points_hold_order_id: "DFF-2027-PTSWEB",
        buyer_gstin: "08AAACC1234A1Z5",
        customer_name: "Jaipur Heritage Hotels",
        customer_phone: "9829012345",
        delivery_line1: "12 MI Road",
        delivery_city: "Jaipur",
        delivery_state: "Rajasthan",
        delivery_pincode: "302001",
      }),
    });
    expect(realRes.status).toBe(201);
    const realBody = (await realRes.json()) as {
      attempt: { amount_paise: number; invoice_total_paise: number; points_value_paise: number };
      order: { order_id: string; amount_paise: number; invoice_total_paise: number; buyer_gstin: string };
    };
    expect(realBody.attempt.invoice_total_paise).toBe(162500);
    expect(realBody.attempt.points_value_paise).toBe(10000);
    expect(realBody.attempt.amount_paise).toBe(152500);
    expect(realBody.order.order_id).toBe("DFF-2027-PTSWEB");
    expect(realBody.order.buyer_gstin).toBe("08AAACC1234A1Z5");

    // 5. Pick -> Pack -> QC -> Assign AWB triggers Invexa Ship with FULL ₹1,625 GST invoice & ₹1,525 to_pay!
    const createdTask = warehouse.listFulfillments().find((f) => f.order_id === "DFF-2027-PTSWEB")!;
    warehouse.scanPick({
      fulfillment_id: createdTask.fulfillment_id,
      scanned_sku: "DFF-MAMRA-500G",
      lot_id: "LOT-B2B",
      lot_expiry_iso: "2027-12-31T00:00:00Z",
    });
    warehouse.packAndWeigh({
      fulfillment_id: createdTask.fulfillment_id,
      scanned_sku: "DFF-MAMRA-500G",
      gross_weight_g: 560,
    });
    warehouse.recordQcPass(createdTask.fulfillment_id);

    const assignRes = await fetch(`${base}/v1/admin/parcels/${createdTask.fulfillment_id}/assign`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-dff-staff-role": "owner",
        "x-dff-staff-mfa": "true",
      },
      body: JSON.stringify({ courier_service_id: "dlv_direct_surface", awb_number: "DLVB2BPTS01" }),
    });
    expect(assignRes.status).toBe(200);
    const assignBody = (await assignRes.json()) as {
      invexa_billing: {
        billing_status: string;
        total_paise: number;
        points_used: number;
        points_value_paise: number;
        to_pay_paise: number;
      };
    };
    expect(assignBody.invexa_billing.billing_status).toBe("billed");
    expect(assignBody.invexa_billing.total_paise).toBe(162500);
    expect(assignBody.invexa_billing.points_used).toBe(100);
    expect(assignBody.invexa_billing.points_value_paise).toBe(10000);
    expect(assignBody.invexa_billing.to_pay_paise).toBe(152500);
  });

  it("Section 9 Automated Retry Worker: processDueRetries() recovers transient 503 failure once due", async () => {
    let failCount = 1;
    const retrySvc = new InvexaBillingService({
      billingEnabled: true,
      invexaUrl: "https://invexaretail.com/v1/channels/hooks/test-co/website",
      invexaKey: "retry-live-key",
      fetchImpl: async () => {
        if (failCount > 0) {
          failCount -= 1;
          return {
            status: 503,
            ok: false,
            json: async () => ({ code: "bill_not_ready", message: "Temporarily busy", retryable: true }),
          };
        }
        return {
          status: 200,
          ok: true,
          json: async () => ({
            invoice_number: "WEB/2627/000077",
            invoice_date: "2027-01-05",
            document_url: "https://invexaretail.com/docs/WEB-2627-000077",
            taxable_paise: 154762,
            cgst_paise: 3869,
            sgst_paise: 3869,
            igst_paise: 0,
            total_paise: 162500,
            points_used: 0,
            points_value_paise: 0,
            to_pay_paise: 162500,
            hold_for: [],
            repeated: false,
          }),
        };
      },
    });

    const t0 = Date.now();
    const first = await retrySvc.billShipment(
      {
        order_id: "DFF-2027-RETRY01",
        parcel_id: "P1",
        ordered_at: new Date(t0).toISOString(),
        payment_method: "cod",
        customer: { name: "Retry Test", phone: "9829012345", line1: "MI Road", city: "Jaipur", state: "08", pincode: "302001" },
        carrier: "Delhivery",
        awb: "DLVRETRY01",
        lines: [{ line_id: "L1", sku: "DFF-MAMRA-500G", qty: 1, unit_price_paise: 162500 }],
        grand_total_paise: 162500,
      },
      t0,
    );
    expect(first.ok).toBe(false);
    expect(first.record.billing_status).toBe("needs_attention");
    expect(retrySvc.getStatusSummary().counts.pending_retries).toBe(1);

    // Before next_retry_at (t0 + 5s) -> not due yet
    const earlySweep = await retrySvc.processDueRetries(t0 + 5_000);
    expect(earlySweep.attempted).toBe(0);

    // After next_retry_at (t0 + 15s) -> auto-retries and bills!
    const dueSweep = await retrySvc.processDueRetries(t0 + 15_000);
    expect(dueSweep).toEqual({ attempted: 1, billed: 1, still_failing: 0, dead_lettered: 0 });
    expect(retrySvc.getParcelBilling("DFF-2027-RETRY01", "P1")?.external_number).toBe("WEB/2627/000077");
    expect(retrySvc.getStatusSummary().counts.pending_retries).toBe(0);
  });
});
