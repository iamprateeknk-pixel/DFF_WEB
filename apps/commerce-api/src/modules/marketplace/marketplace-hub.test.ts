import { afterEach, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { CatalogueService } from "../catalogue/catalogue-service.js";
import { InventoryReservationService } from "../inventory/reservation-service.js";
import { FinancialDocumentService } from "../taxation/financial-document-service.js";
import { WarehouseFulfillmentService } from "../fulfillment/warehouse-service.js";
import { CheckoutPaymentService } from "../checkout/checkout-service.js";
import { BrandedTrackingService } from "../fulfillment/tracking-service.js";
import { DurableOutboxWorker } from "../integration-hub/outbox-worker.js";
import { AuditTrailService } from "../audit/audit-service.js";
import { createStaffPrincipalResolver } from "../../security/staff-auth.js";
import { createCommerceFacadeServer } from "../../http/facade-server.js";
import { MarketplaceHubService } from "./marketplace-hub-service.js";

function buildTestHub() {
  const catalogue = new CatalogueService(
    [{ id: "cat_almonds", slug: "almonds", name: "Almonds", parent_id: null, visible: true }],
    [
      {
        id: "prod_mamra",
        slug: "iranian-mamra-almonds",
        name: "Iranian Mamra Almonds",
        category_id: "cat_almonds",
        status: "published",
        aliases: ["badam"],
        description: "Unbleached Mamra almonds",
        food_profile: {
          ingredients: "100% Mamra Almonds",
          allergens: "Tree Nuts",
          storage: "Cool dry place",
          shelf_life: "6 months",
          origin: "Iran",
          grade: "Bold",
          fssai_verified_date: "2026-11-15",
          manufacturer_packer: "Chirasvi Retail Pvt. Ltd.",
          nutrition_per_100g: { energy_kcal: 608, protein_g: 21.4, carbs_g: 19.8, fat_g: 52.6, fiber_g: 12.2 },
        },
        variants: [
          {
            id: "var_mamra_250",
            sku: "DFF-MAMRA-250G",
            barcode: null,
            label: "250 g",
            net_weight_g: 250,
            gross_weight_g: 295,
            mrp_paise: 95000,
            price_paise: 84900,
            hsn_code: "08021200",
            gst_rate_bps: 500,
            archived: false,
          },
          {
            id: "var_mamra_500",
            sku: "DFF-MAMRA-500G",
            barcode: null,
            label: "500 g",
            net_weight_g: 500,
            gross_weight_g: 560,
            mrp_paise: 185000,
            price_paise: 162500,
            hsn_code: "08021200",
            gst_rate_bps: 500,
            archived: false,
          },
        ],
      },
    ],
  );
  const inventory = new InventoryReservationService();
  inventory.setStock("var_mamra_250", "loc_jaipur_hq", 50);
  inventory.setStock("var_mamra_500", "loc_jaipur_hq", 30);

  const finance = new FinancialDocumentService();
  const warehouse = new WarehouseFulfillmentService();
  const outbox = new DurableOutboxWorker();
  const audit = new AuditTrailService();

  const hub = new MarketplaceHubService({
    catalogue,
    inventory,
    finance,
    warehouse,
    outbox,
  });

  return { catalogue, inventory, finance, warehouse, outbox, audit, hub };
}

describe("Omnichannel Marketplaces & Quick-Commerce Hub", () => {
  let activeServer: Server | null = null;

  afterEach(async () => {
    if (activeServer) {
      await new Promise<void>((resolve) => activeServer!.close(() => resolve()));
      activeServer = null;
    }
  });

  it("connects all 7 channels, masks secrets safely, and enforces anti-oversell stock formulas", async () => {
    const { hub } = buildTestHub();
    const channels = hub.listChannels();
    expect(channels.map((c) => c.channel)).toEqual([
      "amazon_in",
      "flipkart",
      "meesho",
      "blinkit",
      "swiggy_instamart",
      "zepto",
      "jiomart",
    ]);

    // Configure live API key on Amazon — must switch mode to 'live' and mask key
    const updated = hub.configureChannel("amazon_in", {
      api_key_or_token: "amzn1.spapi.live.secret9988",
      allocation_pct: 50,
      safety_buffer_units: 6,
    });
    expect(updated?.mode).toBe("live");
    expect(updated?.configured).toBe(true);
    expect(updated?.masked_credential).toContain("••••");
    expect(updated?.masked_credential).not.toContain("secret9988");

    // Reject price > MRP on listing upsert
    const badPrice = hub.upsertListing({
      channel: "amazon_in",
      internal_sku: "DFF-MAMRA-250G",
      external_listing_id: "B0MAMRA250",
      channel_mrp_paise: 95000,
      channel_price_paise: 99900,
    });
    expect(badPrice.ok).toBe(false);

    // Map SKU on Amazon & Blinkit
    expect(
      hub.upsertListing({
        channel: "amazon_in",
        internal_sku: "DFF-MAMRA-250G",
        external_listing_id: "B0MAMRA250",
        channel_price_paise: 87900,
      }).ok,
    ).toBe(true);
    expect(
      hub.upsertListing({
        channel: "blinkit",
        internal_sku: "DFF-MAMRA-250G",
        external_listing_id: "BLK-55012",
        channel_price_paise: 84900,
      }).ok,
    ).toBe(true);

    // Master ATP = 50; Amazon (buffer 6, alloc 50%) => floor((50-6)*0.5) = 22
    // Blinkit (buffer 5, alloc 80%) => floor((50-5)*0.8) = 36
    const syncRes = await hub.syncStockAcrossChannels({ trigger_reason: "unit_test" });
    expect(syncRes.synced_count).toBe(2);
    const listings = hub.listListings();
    expect(listings.find((l) => l.channel === "amazon_in")?.last_pushed_qty).toBe(22);
    expect(listings.find((l) => l.channel === "blinkit")?.last_pushed_qty).toBe(36);
  });

  it("enforces Blinkit/Zepto >=75% shelf-life FEFO gate, issues B2B GST invoice & handles Short-GRN quarantine + credit note", async () => {
    const { hub, inventory, finance, warehouse } = buildTestHub();
    hub.upsertListing({
      channel: "amazon_in",
      internal_sku: "DFF-MAMRA-250G",
      external_listing_id: "B0MAMRA250",
    });
    hub.upsertListing({
      channel: "blinkit",
      internal_sku: "DFF-MAMRA-250G",
      external_listing_id: "BLK-55012",
    });

    const poRes = hub.ingestOrderOrPo({
      channel: "blinkit",
      draft: {
        external_order_id: "BLK-PO-TEST-101",
        order_type: "b2b_po",
        payment_mode: "b2b_credit_30d",
        buyer_name: "Blink Commerce Pvt Ltd",
        buyer_gstin: "08AAICB7214N1Z4",
        buyer_state_code: "08",
        dark_store_or_city: "Blinkit Sitapura Jaipur",
        shipping_address_line: "Sitapura, Jaipur 302022",
        sla_hours: 36,
        items: [{ internal_sku: "DFF-MAMRA-250G", quantity: 10 }],
      },
    });
    expect(poRes.ok).toBe(true);
    if (!poRes.ok) return;

    // 1. Accept & Reserve Stock -> ATP drops 50 -> 40 & auto-fans out to Amazon & Blinkit!
    const acc = await hub.acceptAndReserveOrder(poRes.order.id);
    expect(acc.ok).toBe(true);
    if (!acc.ok) return;
    expect(inventory.getAvailableToPromise("var_mamra_250", "loc_jaipur_hq")).toBe(40);
    expect(acc.stock_fanout_synced).toBe(2);

    // 2. Pack with 60% shelf-life MUST BE BLOCKED on Blinkit (requires >= 75%)
    const blockedPack = hub.packOrderOrPo(poRes.order.id, {
      batch_lot: "LOT-OLD-60",
      expiry_iso: "2027-06-30T00:00:00.000Z",
      remaining_shelf_life_pct: 60,
      actor_id: "staff_wh",
    });
    expect(blockedPack.ok).toBe(false);
    if (!blockedPack.ok) {
      expect(blockedPack.code).toBe("SHELF_LIFE_BELOW_CHANNEL_MINIMUM");
    }

    // 3. Pack with 90% shelf-life succeeds & issues ASN + Delivery Challan
    const okPack = hub.packOrderOrPo(poRes.order.id, {
      batch_lot: "LOT-FRESH-90",
      expiry_iso: "2027-07-30T00:00:00.000Z",
      remaining_shelf_life_pct: 90,
      actor_id: "staff_wh",
    });
    expect(okPack.ok).toBe(true);
    if (!okPack.ok) return;
    expect(okPack.order.asn_number).toMatch(/^ASN-BLK-/);
    expect(okPack.order.challan_number).toMatch(/^DFF\/DC\//);

    // 4. Generate Real B2B GST Invoice (Intra-state 08 -> CGST + SGST)
    const invRes = hub.generateGstInvoiceForOrder(poRes.order.id);
    expect(invRes.ok).toBe(true);
    if (!invRes.ok) return;
    expect(invRes.invoice.invoice_number).toMatch(/^DFF\/2627\//);
    expect(invRes.invoice.invoice_number.length).toBeLessThanOrEqual(16);
    expect(invRes.invoice.snapshot.cgst_total_paise).toBeGreaterThan(0);
    expect(invRes.invoice.snapshot.igst_total_paise).toBe(0);

    // 5. Dispatch & Record Short GRN (8 received out of 10 -> 2 short -> auto Credit Note + Quarantine!)
    expect(hub.dispatchOrderOrPo(poRes.order.id).ok).toBe(true);
    const grn = hub.completeDeliveryOrGrn(poRes.order.id, {
      grn_received_qty: 8,
      actor_id: "staff_wh",
    });
    expect(grn.ok).toBe(true);
    if (!grn.ok) return;
    expect(grn.shortage_qty).toBe(2);
    expect(grn.credit_note_number).toMatch(/^DFFC\/2627\//);
    expect(grn.credit_note_number!.length).toBeLessThanOrEqual(16);
    expect(finance.listCreditNotes().length).toBe(1);
    expect(warehouse.listReturns().length).toBe(1);
    expect(warehouse.listReturns()[0]?.auto_restocked).toBe(false);

    // 6. Payout Reconciliation detects ₹45 overcharge mismatch
    const stl = hub.recordSettlement({
      channel: "blinkit",
      settlement_batch_id: "BLK-NEFT-01",
      external_order_id: "BLK-PO-TEST-101",
      settled_net_paise: invRes.order.expected_net_payout_paise - 4500,
      bank_utr: "HDFCN26365999",
    });
    expect(stl.ok).toBe(true);
    if (stl.ok) {
      expect(stl.settlement.status).toBe("mismatch_exception");
      expect(stl.settlement.variance_paise).toBe(-4500);
    }

    // 7. Printable GST Invoice & 4x6 ASN Label HTML contain Buyer GSTIN & ASN
    const invHtml = hub.renderGstInvoiceHtml(poRes.order.id)!;
    expect(invHtml).toContain("08AAICB7214N1Z4");
    expect(invHtml).toContain("B2B GST TAX INVOICE");
    const labelHtml = hub.renderShippingLabelHtml(poRes.order.id)!;
    expect(labelHtml).toContain("ASN-BLK-");
  });

  it("serves HTTP marketplace routes with RBAC/MFA guard and authenticates channel webhooks", async () => {
    const { catalogue, inventory, finance, warehouse, outbox, audit, hub } = buildTestHub();
    const server = createCommerceFacadeServer({
      catalogue,
      checkout: new CheckoutPaymentService({
        pickupPin: "302001",
        freeShippingThresholdPaise: 149900,
        flatShippingPaise: 9900,
        codFeePaise: 4900,
        quoteTtlMs: 900_000,
        razorpaySecret: "test-secret",
        razorpayWebhookSecret: "test-webhook-secret",
        shiprocket: { fetchQuotes: async () => [] },
        inventory,
        getLocalCourierPolicies: () => [],
      }),
      tracking: new BrandedTrackingService(),
      warehouse,
      inventory,
      finance,
      outbox,
      audit,
      marketplaceHub: hub,
      resolveStaffPrincipal: createStaffPrincipalResolver({ allowSandboxHeaders: true }),
    });
    activeServer = server;
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;

    // Privileged owner without MFA must be rejected (403)
    const noMfa = await fetch(`${base}/v1/admin/marketplaces/overview`, {
      headers: { "x-dff-staff-role": "owner", "x-dff-staff-mfa": "false" },
    });
    expect(noMfa.status).toBe(403);

    // Owner with MFA gets overview with all 7 channels
    const okOverview = await fetch(`${base}/v1/admin/marketplaces/overview`, {
      headers: { "x-dff-staff-role": "owner", "x-dff-staff-mfa": "true" },
    });
    expect(okOverview.status).toBe(200);
    const overviewBody = (await okOverview.json()) as { kpis: { total_channels: number } };
    expect(overviewBody.kpis.total_channels).toBe(7);

    // Webhook with bad x-api-key rejected (401)
    const badWh = await fetch(`${base}/v1/webhooks/marketplaces/zepto`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": "wrong-token" },
      body: JSON.stringify({
        external_order_id: "ZEP-WH-01",
        items: [{ internal_sku: "DFF-MAMRA-250G", quantity: 2 }],
      }),
    });
    expect(badWh.status).toBe(401);

    // Webhook with valid x-api-key ingests idempotently (200)
    const goodWh = await fetch(`${base}/v1/webhooks/marketplaces/zepto`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": "local-dev-zepto-webhook" },
      body: JSON.stringify({
        external_order_id: "ZEP-WH-01",
        buyer_name: "Kiranakart Technologies Pvt Ltd",
        buyer_gstin: "07AAICK4821D1Z2",
        buyer_state_code: "07",
        items: [{ internal_sku: "DFF-MAMRA-250G", quantity: 2 }],
      }),
    });
    expect(goodWh.status).toBe(200);
    const whBody = (await goodWh.json()) as { received: boolean; order: { order_type: string } };
    expect(whBody.received).toBe(true);
    expect(whBody.order.order_type).toBe("b2b_po");
  });
});
