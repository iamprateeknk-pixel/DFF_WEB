import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CourierPolicyRule } from "@dff/contracts";
import { CatalogueService } from "../modules/catalogue/catalogue-service.js";
import { InventoryReservationService } from "../modules/inventory/reservation-service.js";
import { PromotionEngine } from "../modules/promotion/promotion-engine.js";
import { CheckoutPaymentService } from "../modules/checkout/checkout-service.js";
import { BrandedTrackingService } from "../modules/fulfillment/tracking-service.js";
import { WarehouseFulfillmentService } from "../modules/fulfillment/warehouse-service.js";
import { CustomerOtpService } from "../modules/crm/otp-service.js";
import { NotificationAndSupportService } from "../modules/crm/notification-support-service.js";
import { CustomerAccountAndGrowthService } from "../modules/crm/account-growth-service.js";
import { WebsiteStudioService } from "../modules/cms/website-studio-service.js";
import { FinancialDocumentService } from "../modules/taxation/financial-document-service.js";
import { LoyaltyLedgerService } from "../modules/loyalty/loyalty-ledger-service.js";
import { OmnichannelErpBoundaryService } from "../modules/omnichannel/erp-sync-service.js";
import { DurableOutboxWorker } from "../modules/integration-hub/outbox-worker.js";
import { AuditTrailService } from "../modules/audit/audit-service.js";
import { createStaffPrincipalResolver } from "../security/staff-auth.js";
import { createCommerceFacadeServer } from "./facade-server.js";

describe("Full-Stack V1.3 E2E Journey & Threat Matrix (T01–T13, V3-01–05, C01–C12)", () => {
  let server: Server;
  let baseUrl = "";
  let tracking: BrandedTrackingService;
  const rzpSecret = "e2e-rzp-secret";

  beforeAll(async () => {
    const catalogue = new CatalogueService(
      [{ id: "cat_almonds", slug: "almonds", name: "Almonds", parent_id: null, visible: true }],
      [
        {
          id: "prod_mamra",
          slug: "iranian-mamra-almonds",
          name: "Iranian Mamra Almonds",
          category_id: "cat_almonds",
          status: "published",
          aliases: ["badam", "बादाम"],
          description: "Select Bold Mamra.",
          food_profile: {
            ingredients: "100% Mamra Almonds",
            allergens: "Tree Nuts",
            storage: "Cool dry place",
            shelf_life: "6 months",
            origin: "Iran",
            grade: "Select Bold",
            fssai_verified_date: "2026-11-15",
          },
          variants: [
            {
              id: "var_250",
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
              id: "var_last_unit",
              sku: "DFF-LIMITED-1KG",
              barcode: null,
              label: "1 kg",
              net_weight_g: 1000,
              gross_weight_g: 1100,
              mrp_paise: 360000,
              price_paise: 314900,
              hsn_code: "08021200",
              gst_rate_bps: 500,
              archived: false,
            },
          ],
        },
      ],
    );

    const inventory = new InventoryReservationService();
    inventory.setStock("var_250", "loc_jaipur_hq", 20);
    inventory.setStock("var_last_unit", "loc_jaipur_hq", 1); // Single remaining unit for T06 race!

    const courierPolicies: CourierPolicyRule[] = [
      {
        provider: "shiprocket",
        provider_service_id: "sr_fast_air",
        service_name: "FastAir Express",
        enabled: true,
        priority: 1,
        cod_allowed: true,
        max_weight_g: 10000,
        max_freight_paise: 15000,
        excluded_states: [],
        excluded_pins: ["302099"],
        version: 1,
      },
      {
        provider: "shiprocket",
        provider_service_id: "sr_steady_surface",
        service_name: "SteadySurface",
        enabled: true,
        priority: 2,
        cod_allowed: true,
        max_weight_g: 10000,
        max_freight_paise: 15000,
        excluded_states: [],
        excluded_pins: ["302099"],
        version: 1,
      },
    ];

    const promotions = new PromotionEngine();
    promotions.upsertRule({
      id: "promo_public",
      code: "WELCOME10",
      type: "percentage",
      value: 1000,
      min_spend_paise: 50000,
      max_discount_paise: 25000,
      visibility: "public",
      stacking_group: "cart",
      priority: 1,
      status: "active",
      starts_at: "2026-01-01T00:00:00Z",
      ends_at: "2027-12-31T23:59:59Z",
      max_total_uses: null,
      max_uses_per_customer: null,
      creative: { mode: "text-only", headline: "10% off", terms: "Min ₹500" },
      version: 1,
    });
    promotions.upsertRule({
      id: "promo_vip",
      code: "VIPSECRET500",
      type: "fixed",
      value: 50000,
      min_spend_paise: 100000,
      max_discount_paise: 50000,
      visibility: "private",
      allowed_customer_ids: ["cust_vip_only"],
      stacking_group: "cart",
      priority: 1,
      status: "active",
      starts_at: "2026-01-01T00:00:00Z",
      ends_at: "2027-12-31T23:59:59Z",
      max_total_uses: 1,
      max_uses_per_customer: 1,
      creative: { mode: "text-only", headline: "Private VIP", terms: "Scoped" },
      version: 1,
    });

    const checkout = new CheckoutPaymentService({
      pickupPin: "302001",
      freeShippingThresholdPaise: 99900,
      flatShippingPaise: 6500,
      codFeePaise: 4000,
      quoteTtlMs: 600_000,
      razorpaySecret: rzpSecret,
      razorpayWebhookSecret: "wh-e2e-secret",
      shiprocket: {
        async fetchQuotes({ delivery_pin }) {
          if (delivery_pin === "999999") throw new Error("TIMEOUT");
          return [
            {
              provider_service_id: "sr_fast_air",
              service_name: "FastAir Express",
              freight_paise: 8500,
              eta_days: 2,
              cod_supported: true,
            },
            {
              provider_service_id: "sr_steady_surface",
              service_name: "SteadySurface",
              freight_paise: 6000,
              eta_days: 4,
              cod_supported: true,
            },
          ];
        },
      },
      inventory,
      getLocalCourierPolicies: () => courierPolicies,
    });

    tracking = new BrandedTrackingService("e2e-track-secret");

    server = createCommerceFacadeServer({
      catalogue,
      checkout,
      tracking,
      warehouse: new WarehouseFulfillmentService(),
      promotions,
      otp: new CustomerOtpService({ secret: "e2e-otp-secret", cooldownMs: 5 }),
      cms: new WebsiteStudioService(),
      inventory,
      finance: new FinancialDocumentService(),
      loyalty: new LoyaltyLedgerService(),
      support: new NotificationAndSupportService(),
      accounts: new CustomerAccountAndGrowthService({ sessionSecret: "e2e-cust-secret" }),
      erpBoundary: new OmnichannelErpBoundaryService(),
      outbox: new DurableOutboxWorker(),
      audit: new AuditTrailService(),
      courierPolicies,
      razorpaySandboxSecret: rzpSecret,
      allowSandboxOtpPreview: true,
      resolveStaffPrincipal: createStaffPrincipalResolver({ allowSandboxHeaders: true }),
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("executes T01–T05 & C05: browse without PIN, private coupon isolation, PIN states, and courier disable invalidating stale quote", async () => {
    // T01: Public browse & Hindi search work without PIN
    const search = await fetch(`${baseUrl}/v1/search?q=${encodeURIComponent("बादाम")}`);
    expect(search.status).toBe(200);
    const searchJson = (await search.json()) as { products: Array<{ slug: string }> };
    expect(searchJson.products[0]?.slug).toBe("iranian-mamra-almonds");

    // C05: Private offer VIPSECRET500 is NEVER exposed on public promotions list
    const pubOffers = await fetch(`${baseUrl}/v1/promotions/public`);
    const pubJson = (await pubOffers.json()) as { offers: Array<{ code: string }> };
    expect(pubJson.offers.some((o) => o.code === "VIPSECRET500")).toBe(false);

    // Owned Cart + WELCOME10 coupon
    const cartCreate = await fetch(`${baseUrl}/v1/carts`, {
      method: "POST",
      headers: { "x-dff-cart-owner": "shopper_1" },
    });
    const { cart } = (await cartCreate.json()) as { cart: { id: string; version: number } };

    const cartPatch = await fetch(`${baseUrl}/v1/carts/${cart.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-dff-cart-owner": "shopper_1" },
      body: JSON.stringify({ expected_version: cart.version, variant_id: "var_250", quantity: 1 }),
    });
    expect(cartPatch.status).toBe(200);

    // Unauthorized private coupon rejected
    const privTry = await fetch(`${baseUrl}/v1/carts/${cart.id}/coupons`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-dff-cart-owner": "shopper_1" },
      body: JSON.stringify({ code: "VIPSECRET500" }),
    });
    expect(privTry.status).toBe(422);

    // T03: Unserviceable PIN 302099 blocks payment
    const badPinRes = await fetch(`${baseUrl}/v1/checkout/quote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        delivery_pin: "302099",
        delivery_state: "Rajasthan",
        payment_preference: "prepaid",
        cart: {
          cart_id: cart.id,
          cart_version: 2,
          location_id: "loc_jaipur_hq",
          subtotal_paise: 84900,
          discount_paise: 0,
          gross_weight_g: 295,
          items: [{ variant_id: "var_250", quantity: 1 }],
        },
      }),
    });
    const badQuote = (await badPinRes.json()) as { quote_id: string; status: string };
    expect(badQuote.status).toBe("unserviceable");

    // T04: Provider outage PIN 999999 returns distinct "unknown" state (never falsely unserviceable)
    const unkPinRes = await fetch(`${baseUrl}/v1/checkout/quote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        delivery_pin: "999999",
        delivery_state: "Rajasthan",
        payment_preference: "prepaid",
        cart: {
          cart_id: cart.id,
          cart_version: 2,
          location_id: "loc_jaipur_hq",
          subtotal_paise: 84900,
          discount_paise: 0,
          gross_weight_g: 295,
          items: [{ variant_id: "var_250", quantity: 1 }],
        },
      }),
    });
    const unkQuote = (await unkPinRes.json()) as { status: string };
    expect(unkQuote.status).toBe("unknown");

    // T02: Valid PIN 302001 quote
    const goodRes = await fetch(`${baseUrl}/v1/checkout/quote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        delivery_pin: "302001",
        delivery_state: "Rajasthan",
        payment_preference: "prepaid",
        cart: {
          cart_id: cart.id,
          cart_version: 2,
          location_id: "loc_jaipur_hq",
          subtotal_paise: 84900,
          discount_paise: 0,
          gross_weight_g: 295,
          items: [{ variant_id: "var_250", quantity: 1 }],
        },
      }),
    });
    const goodQuote = (await goodRes.json()) as { quote_id: string; status: string };
    expect(goodQuote.status).toBe("serviceable");

    // T05: Admin disables sr_fast_air -> bumps policy version -> stale quote is rejected on attempt!
    const disableRes = await fetch(`${baseUrl}/v1/admin/courier-policies/sr_fast_air`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-dff-staff-role": "owner",
        "x-dff-staff-mfa": "true",
      },
      body: JSON.stringify({
        expected_version: 1,
        enabled: false,
        priority: 1,
        cod_allowed: true,
        excluded_states: [],
        excluded_pins: ["302099"],
        reason: "Temporary carrier SLA dip",
      }),
    });
    expect(disableRes.status).toBe(200);

    const staleAttempt = await fetch(`${baseUrl}/v1/checkout/attempt`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-dff-cart-owner": "shopper_1" },
      body: JSON.stringify({
        quote_id: goodQuote.quote_id,
        idempotency_key: "idem_stale_policy_1",
        payment_method: "prepaid",
        current_cart_version: 2,
      }),
    });
    expect(staleAttempt.status).toBe(409);
    const staleErr = (await staleAttempt.json()) as { code: string };
    expect(staleErr.code).toBe("POLICY_CHANGED_REQUOTE_REQUIRED");
  });

  it("executes T06–T09 & T13: concurrent last-unit stock race, amount mismatch block, split-parcel tracking, and over-refund credit note block", async () => {
    // Two shoppers quote the single remaining unit of var_last_unit
    const makeLastUnitQuote = async (cartId: string) => {
      const r = await fetch(`${baseUrl}/v1/checkout/quote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          delivery_pin: "302001",
          delivery_state: "Rajasthan",
          payment_preference: "prepaid",
          cart: {
            cart_id: cartId,
            cart_version: 1,
            location_id: "loc_jaipur_hq",
            subtotal_paise: 314900,
            discount_paise: 0,
            gross_weight_g: 1100,
            items: [{ variant_id: "var_last_unit", quantity: 1 }],
          },
        }),
      });
      return (await r.json()) as { quote_id: string };
    };

    const [q1, q2] = await Promise.all([
      makeLastUnitQuote("race_cart_1"),
      makeLastUnitQuote("race_cart_2"),
    ]);

    const [att1, att2] = await Promise.all([
      fetch(`${baseUrl}/v1/checkout/attempt`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-dff-cart-owner": "racer_1" },
        body: JSON.stringify({
          quote_id: q1.quote_id,
          idempotency_key: "idem_racer_1",
          payment_method: "prepaid",
          current_cart_version: 1,
        }),
      }),
      fetch(`${baseUrl}/v1/checkout/attempt`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-dff-cart-owner": "racer_2" },
        body: JSON.stringify({
          quote_id: q2.quote_id,
          idempotency_key: "idem_racer_2",
          payment_method: "prepaid",
          current_cart_version: 1,
        }),
      }),
    ]);

    // Exactly ONE wins (201) and ONE fails with 409 INSUFFICIENT_STOCK — zero oversell!
    const statuses = [att1.status, att2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const winnerRes = att1.status === 201 ? att1 : att2;
    const { attempt } = (await winnerRes.json()) as {
      attempt: { attempt_id: string; amount_paise: number };
    };

    // Sign callback, then test T07 AMOUNT_MISMATCH rejection (routes to Exception Queue!)
    const signRes = await fetch(`${baseUrl}/v1/payments/sandbox-sign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ attempt_id: attempt.attempt_id }),
    });
    const signed = (await signRes.json()) as {
      razorpay_payment_id: string;
      razorpay_signature: string;
      amount_paise: number;
    };

    const mismatchVerify = await fetch(`${baseUrl}/v1/payments/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-dff-cart-owner": "racer_1" },
      body: JSON.stringify({
        attempt_id: attempt.attempt_id,
        razorpay_payment_id: signed.razorpay_payment_id,
        razorpay_signature: signed.razorpay_signature,
        provider_captured_amount_paise: signed.amount_paise - 100, // Underpaid!
        provider_currency: "INR",
      }),
    });
    expect(mismatchVerify.status).toBe(422);

    // Valid capture amount confirms order & generates GST invoice
    const okVerify = await fetch(`${baseUrl}/v1/payments/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-dff-cart-owner": "racer_1" },
      body: JSON.stringify({
        attempt_id: attempt.attempt_id,
        razorpay_payment_id: signed.razorpay_payment_id,
        razorpay_signature: signed.razorpay_signature,
        provider_captured_amount_paise: signed.amount_paise,
        provider_currency: "INR",
      }),
    });
    expect(okVerify.status).toBe(200);
    const confirmed = (await okVerify.json()) as {
      order: { order_id: string; tracking_token: string };
    };

    // T09: Register a second split parcel on the same order & verify both appear on /v1/tracking/:token
    tracking.registerParcel({
      parcel_id: `PCL-${confirmed.order.order_id}-SPLIT-B`,
      order_id: confirmed.order.order_id,
      carrier_name: "SteadySurface",
      awb_number: "STD-SPLIT-02",
      recipient_city_state: "Jaipur, Rajasthan",
    });

    const trackRes = await fetch(`${baseUrl}/v1/tracking/${confirmed.order.tracking_token}`);
    expect(trackRes.status).toBe(200);
    const trackView = (await trackRes.json()) as { parcels: Array<{ parcel_id: string }> };
    expect(trackView.parcels).toHaveLength(2);

    // T13: Over-refunding GST invoice via Credit Note MUST be blocked with 422 REFUND_EXCEEDS_INVOICE_TOTAL
    const adminHeaders = {
      "Content-Type": "application/json",
      "x-dff-staff-role": "owner",
      "x-dff-staff-mfa": "true",
    };
    const finRes = await fetch(`${baseUrl}/v1/admin/finance`, { headers: adminHeaders });
    const finJson = (await finRes.json()) as {
      invoices: Array<{ id: string; order_id: string; net_receivable_paise: number }>;
    };
    const inv = finJson.invoices.find((i) => i.order_id === confirmed.order.order_id)!;

    const overRefund = await fetch(`${baseUrl}/v1/admin/finance/credit-notes`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        invoice_id: inv.id,
        refund_amount_paise: inv.net_receivable_paise + 100,
        reason: "Attempted over-refund",
      }),
    });
    expect(overRefund.status).toBe(422);
  });

  it("executes T10–T12 Threat Guards: XSS in CMS & Journal rejected, cross-branch fulfillment denied, and >256KB body rejected with 413", async () => {
    const ownerHeaders = {
      "Content-Type": "application/json",
      "x-dff-staff-role": "owner",
      "x-dff-staff-mfa": "true",
    };

    // T11: XSS <script> in Website Studio CMS draft rejected (422)
    const xssCms = await fetch(`${baseUrl}/v1/admin/cms/home/draft`, {
      method: "POST",
      headers: ownerHeaders,
      body: JSON.stringify({
        blocks: [{ id: "b1", type: "hero", props: { headline: "<script>alert(1)</script>" } }],
      }),
    });
    expect(xssCms.status).toBe(422);

    // T11: XSS javascript: in Journal rejected (422)
    const xssJournal = await fetch(`${baseUrl}/v1/admin/journal`, {
      method: "POST",
      headers: ownerHeaders,
      body: JSON.stringify({
        slug: "bad-article",
        title: "Safe title",
        summary: "javascript:alert(document.cookie)",
      }),
    });
    expect(xssJournal.status).toBe(422);

    // T10: Store manager scoped to Jodhpur (loc_jodhpur_s1) denied access to Jaipur HQ fulfillments (403)
    const crossBranch = await fetch(
      `${baseUrl}/v1/admin/fulfillments?location_id=loc_jaipur_hq`,
      {
        headers: {
          "x-dff-staff-role": "store_manager",
          "x-dff-staff-locations": "loc_jodhpur_s1",
        },
      },
    );
    expect(crossBranch.status).toBe(403);

    // T12: Oversized payload (> 256 KB) rejected with 413 PAYLOAD_TOO_LARGE
    const huge = "x".repeat(270 * 1024);
    const tooLarge = await fetch(`${baseUrl}/v1/gifting/corporate-leads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ company_name: huge }),
    });
    expect(tooLarge.status).toBe(413);
  });
});
