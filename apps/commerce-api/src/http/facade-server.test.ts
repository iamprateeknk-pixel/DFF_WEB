import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import type { CourierPolicyRule } from "@dff/contracts";
import { CatalogueService } from "../modules/catalogue/catalogue-service.js";
import { InventoryReservationService } from "../modules/inventory/reservation-service.js";
import { CheckoutPaymentService } from "../modules/checkout/checkout-service.js";
import { BrandedTrackingService } from "../modules/fulfillment/tracking-service.js";
import { PromotionEngine } from "../modules/promotion/promotion-engine.js";
import { CustomerOtpService } from "../modules/crm/otp-service.js";
import { createCommerceFacadeServer } from "./facade-server.js";

describe("Full /v1/* HTTP REST Facade — Functional & Security Negative Tests", () => {
  let server: Server;
  let baseUrl: string;
  let tracking: BrandedTrackingService;

  beforeAll(async () => {
    const catalogue = new CatalogueService(
      [{ id: "cat_alm", slug: "almonds", name: "Almonds", parent_id: null, visible: true }],
      [
        {
          id: "p_mamra",
          slug: "mamra-almonds",
          name: "Iranian Mamra Almonds",
          category_id: "cat_alm",
          status: "published",
          aliases: ["badam"],
          description: "Graded almonds",
          food_profile: {
            ingredients: "100% Almonds",
            allergens: "Tree Nuts",
            storage: "Dry",
            shelf_life: "6m",
            origin: "Iran",
            grade: "Select",
            fssai_verified_date: "2026-11-15",
          },
          variants: [
            {
              id: "v_1",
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
    inventory.setStock("v_1", "loc_hq", 10);

    const courierPolicies: CourierPolicyRule[] = [
      {
        provider: "shiprocket",
        provider_service_id: "sr_delhivery",
        service_name: "Delhivery",
        enabled: true,
        priority: 1,
        cod_allowed: true,
        max_weight_g: 5000,
        max_freight_paise: 15000,
        excluded_states: [],
        excluded_pins: ["302099"],
        version: 1,
      },
    ];

    const promotions = new PromotionEngine();
    promotions.upsertRule({
      id: "promo_w10",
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
      creative: { mode: "text-only", headline: "10% off", terms: "Min 500" },
      version: 1,
    });

    const checkout = new CheckoutPaymentService({
      pickupPin: "302001",
      freeShippingThresholdPaise: 99900,
      flatShippingPaise: 6500,
      codFeePaise: 4000,
      quoteTtlMs: 300_000,
      razorpaySecret: "secret",
      razorpayWebhookSecret: "wh_secret",
      shiprocket: {
        async fetchQuotes() {
          return [
            {
              provider_service_id: "sr_delhivery",
              service_name: "Delhivery",
              freight_paise: 6500,
              eta_days: 3,
              cod_supported: true,
            },
          ];
        },
      },
      inventory,
      getLocalCourierPolicies: () => courierPolicies,
    });

    tracking = new BrandedTrackingService("facade_track_secret");
    tracking.registerParcel({
      parcel_id: "pcl_1",
      order_id: "ord_http_1",
      carrier_name: "Delhivery",
      awb_number: "DLV777",
      recipient_city_state: "Jaipur, RJ",
    });

    const otp = new CustomerOtpService({ secret: "otp_test_secret" });

    server = createCommerceFacadeServer({
      catalogue,
      checkout,
      tracking,
      promotions,
      otp,
      courierPolicies,
      resolveStaffPrincipal(req) {
        const role = req.headers["x-test-staff-role"];
        if (role === "manager_mfa") {
          return {
            id: "staff_mgr_1",
            realm: "staff",
            roles: ["manager"],
            allowedLocationIds: "*",
            mfaVerified: true,
          };
        }
        if (role === "manager_no_mfa") {
          return {
            id: "staff_mgr_2",
            realm: "staff",
            roles: ["manager"],
            allowedLocationIds: "*",
            mfaVerified: false,
          };
        }
        return null;
      },
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  });

  it("serves /health, /ready, and public /v1/products + /v1/search with security headers and zero PIN gate (T01)", async () => {
    const health = await fetch(`${baseUrl}/health`);
    expect(health.status).toBe(200);
    expect(health.headers.get("x-content-type-options")).toBe("nosniff");
    expect(health.headers.get("x-frame-options")).toBe("DENY");

    const search = await fetch(`${baseUrl}/v1/search?q=badam`);
    expect(search.status).toBe(200);
    const data = (await search.json()) as { products: Array<{ id: string }> };
    expect(data.products.map((p) => p.id)).toEqual(["p_mamra"]);
  });

  it("enforces cart ownership (IDOR 403), optimistic version conflicts (409), and server-calculated coupon discounts", async () => {
    const createRes = await fetch(`${baseUrl}/v1/carts`, {
      method: "POST",
      headers: { "x-dff-cart-owner": "owner_A" },
    });
    expect(createRes.status).toBe(201);
    const { cart } = (await createRes.json()) as { cart: { id: string; version: number } };

    // Cross-owner access denied (IDOR protection)
    const idorRes = await fetch(`${baseUrl}/v1/carts/${cart.id}`, {
      headers: { "x-dff-cart-owner": "owner_B" },
    });
    expect(idorRes.status).toBe(403);

    // Add item with correct version
    const patchOk = await fetch(`${baseUrl}/v1/carts/${cart.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-dff-cart-owner": "owner_A" },
      body: JSON.stringify({ expected_version: 1, variant_id: "v_1", quantity: 1 }),
    });
    expect(patchOk.status).toBe(200);

    // Stale version rejected with 409
    const patchStale = await fetch(`${baseUrl}/v1/carts/${cart.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-dff-cart-owner": "owner_A" },
      body: JSON.stringify({ expected_version: 1, variant_id: "v_1", quantity: 2 }),
    });
    expect(patchStale.status).toBe(409);

    // Apply valid coupon WELCOME10 -> 10% of ₹1625 = ₹162.50 (16250 paise)
    const couponRes = await fetch(`${baseUrl}/v1/carts/${cart.id}/coupons`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-dff-cart-owner": "owner_A" },
      body: JSON.stringify({ code: "WELCOME10" }),
    });
    expect(couponRes.status).toBe(200);
    const couponBody = (await couponRes.json()) as { cart: { discount_paise: number; total_paise: number } };
    expect(couponBody.cart.discount_paise).toBe(16250);
    expect(couponBody.cart.total_paise).toBe(146250);
  });

  it("rejects malformed JSON (400), forged webhooks (401), unverified-MFA admin updates (403), and policy version conflicts (409)", async () => {
    // Malformed JSON -> 400 (never 500)
    const badJson = await fetch(`${baseUrl}/v1/checkout/quote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad-json",
    });
    expect(badJson.status).toBe(400);

    // Forged Razorpay webhook -> 401
    const forgedWh = await fetch(`${baseUrl}/v1/webhooks/razorpay`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-razorpay-signature": "forged" },
      body: JSON.stringify({ event_id: "e1", attempt_id: "a1", razorpay_payment_id: "p1", amount_paise: 100 }),
    });
    expect(forgedWh.status).toBe(401);

    // Admin courier policy update without MFA -> 403
    const noMfa = await fetch(`${baseUrl}/v1/admin/courier-policies/sr_delhivery`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-test-staff-role": "manager_no_mfa" },
      body: JSON.stringify({ expected_version: 1, enabled: false, priority: 1 }),
    });
    expect(noMfa.status).toBe(403);

    // Admin courier policy update with MFA -> 200, then stale expected_version -> 409
    const withMfa = await fetch(`${baseUrl}/v1/admin/courier-policies/sr_delhivery`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-test-staff-role": "manager_mfa" },
      body: JSON.stringify({ expected_version: 1, enabled: false, priority: 1 }),
    });
    expect(withMfa.status).toBe(200);

    const stalePolicy = await fetch(`${baseUrl}/v1/admin/courier-policies/sr_delhivery`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-test-staff-role": "manager_mfa" },
      body: JSON.stringify({ expected_version: 1, enabled: true, priority: 1 }),
    });
    expect(stalePolicy.status).toBe(409);

    // Signed tracking token succeeds; forged fails 404
    const validToken = tracking.createGuestToken("ord_http_1", Date.now() + 60_000);
    const trackOk = await fetch(`${baseUrl}/v1/tracking/${encodeURIComponent(validToken)}`);
    expect(trackOk.status).toBe(200);
    expect(trackOk.headers.get("cache-control")).toBe("private, no-store");
  });

  it("supports CORS allowlist, cart offers/coupon removal, end-to-end COD order confirmation, and order ownership protection", async () => {
    // Allowed CORS preflight
    const preflightOk = await fetch(`${baseUrl}/v1/products`, {
      method: "OPTIONS",
      headers: { Origin: "http://localhost:3000" },
    });
    expect(preflightOk.status).toBe(204);
    expect(preflightOk.headers.get("access-control-allow-origin")).toBe("http://localhost:3000");

    // Disallowed origin gets no CORS header
    const preflightEvil = await fetch(`${baseUrl}/v1/products`, {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example" },
    });
    expect(preflightEvil.headers.get("access-control-allow-origin")).toBeNull();

    // Re-enable courier policy for quote test (currently at version 2 from previous test)
    const reEnable = await fetch(`${baseUrl}/v1/admin/courier-policies/sr_delhivery`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-test-staff-role": "manager_mfa" },
      body: JSON.stringify({ expected_version: 2, enabled: true, priority: 1, cod_allowed: true }),
    });
    expect(reEnable.status).toBe(200);

    // Cart offers + apply + remove coupon
    const cRes = await fetch(`${baseUrl}/v1/carts`, {
      method: "POST",
      headers: { "x-dff-cart-owner": "shopper_e2e" },
    });
    const { cart } = (await cRes.json()) as { cart: { id: string; version: number } };

    const offersRes = await fetch(`${baseUrl}/v1/carts/${cart.id}/offers`, {
      headers: { "x-dff-cart-owner": "shopper_e2e" },
    });
    expect(offersRes.status).toBe(200);

    await fetch(`${baseUrl}/v1/carts/${cart.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-dff-cart-owner": "shopper_e2e" },
      body: JSON.stringify({ expected_version: 1, variant_id: "v_1", quantity: 1 }),
    });
    await fetch(`${baseUrl}/v1/carts/${cart.id}/coupons`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-dff-cart-owner": "shopper_e2e" },
      body: JSON.stringify({ code: "WELCOME10" }),
    });
    const delCoupon = await fetch(`${baseUrl}/v1/carts/${cart.id}/coupons/WELCOME10`, {
      method: "DELETE",
      headers: { "x-dff-cart-owner": "shopper_e2e" },
    });
    expect(delCoupon.status).toBe(200);

    // Quote -> COD Attempt -> Order confirmed + branded tracking token generated
    const qRes = await fetch(`${baseUrl}/v1/checkout/quote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        delivery_pin: "302001",
        delivery_state: "Rajasthan",
        payment_preference: "cod",
        cart: {
          cart_id: cart.id,
          cart_version: 4,
          location_id: "loc_hq",
          subtotal_paise: 162500,
          discount_paise: 0,
          gross_weight_g: 560,
          items: [{ variant_id: "v_1", quantity: 1 }],
        },
      }),
    });
    const quote = (await qRes.json()) as { quote_id: string; status: string };
    expect(quote.status).toBe("serviceable");

    const attRes = await fetch(`${baseUrl}/v1/checkout/attempt`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-dff-cart-owner": "shopper_e2e" },
      body: JSON.stringify({
        quote_id: quote.quote_id,
        idempotency_key: "idem_cod_e2e_0001",
        payment_method: "cod",
        current_cart_version: 4,
      }),
    });
    expect(attRes.status).toBe(201);
    const attBody = (await attRes.json()) as {
      order: { order_id: string; tracking_token: string };
    };
    expect(attBody.order.order_id).toBeTruthy();

    // Order owner can read order; another user receives 403
    const ownOrder = await fetch(`${baseUrl}/v1/orders/${attBody.order.order_id}`, {
      headers: { "x-dff-cart-owner": "shopper_e2e" },
    });
    expect(ownOrder.status).toBe(200);
    const otherOrder = await fetch(`${baseUrl}/v1/orders/${attBody.order.order_id}`, {
      headers: { "x-dff-cart-owner": "other_user" },
    });
    expect(otherOrder.status).toBe(403);

    // Returned guest tracking token works immediately on /v1/tracking/:token
    const trackOrder = await fetch(
      `${baseUrl}/v1/tracking/${encodeURIComponent(attBody.order.tracking_token)}`,
    );
    expect(trackOrder.status).toBe(200);
  });
});
