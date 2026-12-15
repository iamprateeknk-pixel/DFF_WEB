import type { CourierPolicyRule } from "@dff/contracts";
import { CatalogueService } from "./modules/catalogue/catalogue-service.js";
import { InventoryReservationService } from "./modules/inventory/reservation-service.js";
import { PromotionEngine } from "./modules/promotion/promotion-engine.js";
import { CheckoutPaymentService } from "./modules/checkout/checkout-service.js";
import { BrandedTrackingService } from "./modules/fulfillment/tracking-service.js";
import { CustomerOtpService } from "./modules/crm/otp-service.js";
import { createCommerceFacadeServer } from "./http/facade-server.js";

/**
 * Runnable HTTP Entrypoint for @dff/commerce-api (port 9000 by default).
 * Boots with synthetic dev fixtures when running locally or in container smoke tests.
 */
const port = Number(process.env.PORT ?? 9000);

const catalogue = new CatalogueService(
  [{ id: "cat_almonds", slug: "almonds", name: "Almonds", parent_id: null, visible: true }],
  [
    {
      id: "prod_mamra_almonds",
      slug: "iranian-mamra-almonds",
      name: "Iranian Mamra Almonds",
      category_id: "cat_almonds",
      status: "published",
      aliases: ["badam", "mamra badam"],
      description: "Naturally oil-rich, unbleached Mamra kernels graded by size.",
      food_profile: {
        ingredients: "100% Whole Mamra Almond Kernels",
        allergens: "Tree Nuts (Almonds)",
        storage: "Store in a cool, dry airtight container",
        shelf_life: "6 months",
        origin: "Iran (Graded & Packed in Jaipur)",
        grade: "Select Bold Mamra",
        fssai_verified_date: "2026-11-15",
      },
      variants: [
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
inventory.setStock("var_mamra_500", "loc_jaipur_hq", 50);

const courierPolicies: CourierPolicyRule[] = [
  {
    provider: "shiprocket",
    provider_service_id: "sr_delhivery_surface",
    service_name: "Delhivery Surface",
    enabled: true,
    priority: 1,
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
  id: "promo_welcome10",
  code: "WELCOME10",
  type: "percentage",
  value: 1000,
  min_spend_paise: 50000,
  max_discount_paise: 25000,
  visibility: "public",
  stacking_group: "cart_discount",
  priority: 1,
  status: "active",
  starts_at: "2026-01-01T00:00:00Z",
  ends_at: "2027-12-31T23:59:59Z",
  max_total_uses: null,
  max_uses_per_customer: 1,
  creative: { mode: "text-only", headline: "10% off first order", terms: "Min ₹500, max ₹250" },
  version: 1,
});

const checkout = new CheckoutPaymentService({
  pickupPin: process.env.SHIPROCKET_DEFAULT_PICKUP_PIN ?? "302001",
  freeShippingThresholdPaise: 99900,
  flatShippingPaise: 6500,
  codFeePaise: 4000,
  quoteTtlMs: 10 * 60 * 1000,
  razorpaySecret: process.env.RAZORPAY_KEY_SECRET ?? "local-dev-razorpay-secret",
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET ?? "local-dev-webhook-secret",
  shiprocket: {
    async fetchQuotes() {
      return [
        {
          provider_service_id: "sr_delhivery_surface",
          service_name: "Delhivery Surface",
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

const tracking = new BrandedTrackingService(process.env.TRACKING_TOKEN_SECRET);
const otp = new CustomerOtpService({ secret: process.env.JWT_SECRET });

const server = createCommerceFacadeServer({
  catalogue,
  checkout,
  tracking,
  promotions,
  otp,
  courierPolicies,
});

server.listen(port, "0.0.0.0", () => {
  console.log(`[DFFCommerce API] Listening on http://0.0.0.0:${port}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
