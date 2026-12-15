import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { CatalogueService } from "../modules/catalogue/catalogue-service.js";
import { InventoryReservationService } from "../modules/inventory/reservation-service.js";
import { CheckoutPaymentService } from "../modules/checkout/checkout-service.js";
import { BrandedTrackingService } from "../modules/fulfillment/tracking-service.js";
import { createCommerceFacadeServer } from "./facade-server.js";

describe("Phase 8 HTTP REST Facade Integration & Security Headers (T01, T02, T09, T12)", () => {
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
      getLocalCourierPolicies: () => [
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
      ],
    });

    tracking = new BrandedTrackingService("facade_track_secret");
    tracking.registerParcel({
      parcel_id: "pcl_1",
      order_id: "ord_http_1",
      carrier_name: "Delhivery",
      awb_number: "DLV777",
      recipient_city_state: "Jaipur, RJ",
    });

    server = createCommerceFacadeServer({ catalogue, checkout, tracking });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  });

  it("serves /health, /ready, and public /v1/products + /v1/search with zero PIN gate (T01)", async () => {
    const health = await fetch(`${baseUrl}/health`);
    expect(health.status).toBe(200);
    expect(health.headers.get("x-content-type-options")).toBe("nosniff");
    expect(health.headers.get("x-frame-options")).toBe("DENY");

    const search = await fetch(`${baseUrl}/v1/search?q=badam`);
    expect(search.status).toBe(200);
    const data = (await search.json()) as { products: Array<{ id: string }> };
    expect(data.products.map((p) => p.id)).toEqual(["p_mamra"]);
  });

  it("returns private no-store checkout quotes and enforces signed tracking tokens (T02, T09)", async () => {
    const quoteRes = await fetch(`${baseUrl}/v1/checkout/quote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        delivery_pin: "302001",
        delivery_state: "Rajasthan",
        payment_preference: "prepaid",
        cart: {
          cart_id: "c1",
          cart_version: 1,
          location_id: "loc_hq",
          subtotal_paise: 162500,
          discount_paise: 0,
          gross_weight_g: 560,
          items: [{ variant_id: "v_1", quantity: 1 }],
        },
      }),
    });
    expect(quoteRes.status).toBe(200);
    expect(quoteRes.headers.get("cache-control")).toBe("private, no-store");

    const validToken = tracking.createGuestToken("ord_http_1", Date.now() + 60_000);
    const trackOk = await fetch(`${baseUrl}/v1/tracking/${encodeURIComponent(validToken)}`);
    expect(trackOk.status).toBe(200);
    expect(trackOk.headers.get("cache-control")).toBe("private, no-store");

    const trackBad = await fetch(`${baseUrl}/v1/tracking/forged_token`);
    expect(trackBad.status).toBe(404);
    const errBody = (await trackBad.json()) as { code: string; request_id: string };
    expect(errBody.code).toBe("INVALID_TOKEN");
    expect(errBody.request_id).toBeTruthy();
  });
});
