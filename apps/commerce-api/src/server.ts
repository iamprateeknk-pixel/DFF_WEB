import type { CourierPolicyRule } from "@dff/contracts";
import { CatalogueService } from "./modules/catalogue/catalogue-service.js";
import { InventoryReservationService } from "./modules/inventory/reservation-service.js";
import { PromotionEngine } from "./modules/promotion/promotion-engine.js";
import { CheckoutPaymentService } from "./modules/checkout/checkout-service.js";
import { BrandedTrackingService } from "./modules/fulfillment/tracking-service.js";
import { WarehouseFulfillmentService } from "./modules/fulfillment/warehouse-service.js";
import { CustomerOtpService } from "./modules/crm/otp-service.js";
import { WebsiteStudioService } from "./modules/cms/website-studio-service.js";
import { AuditTrailService } from "./modules/audit/audit-service.js";
import { ConfigurableProviderAdapter, IntegrationHubRegistry } from "./integrations/adapters.js";
import { createCommerceFacadeServer } from "./http/facade-server.js";
import { runMigrationsUp } from "./db/migration-runner.js";
import { createPgPoolFromEnv, DffPostgresRepository } from "./db/pg-repository.js";

/**
 * Runnable HTTP Entrypoint for @dff/commerce-api (port 9000 by default).
 */
const port = Number(process.env.PORT ?? 9000);

const catalogue = new CatalogueService(
  [
    { id: "cat_almonds", slug: "almonds", name: "Almonds", parent_id: null, visible: true },
    { id: "cat_cashews", slug: "cashews", name: "Cashews", parent_id: null, visible: true },
    { id: "cat_walnuts", slug: "walnuts", name: "Walnuts", parent_id: null, visible: true },
    { id: "cat_dates", slug: "dates-figs", name: "Dates & Figs", parent_id: null, visible: true },
  ],
  [
    {
      id: "prod_mamra_almonds",
      slug: "iranian-mamra-almonds",
      name: "Iranian Mamra Almonds",
      category_id: "cat_almonds",
      status: "published",
      aliases: ["badam", "mamra badam", "बादाम"],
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
    {
      id: "prod_cashew_w180",
      slug: "goan-jumbo-cashews-w180",
      name: "Jumbo Whole Cashews (W180)",
      category_id: "cat_cashews",
      status: "published",
      aliases: ["kaju", "काजू", "cashew"],
      description: "King-size W180 whole ivory cashews with natural creamy crunch.",
      food_profile: {
        ingredients: "100% Whole Cashew Kernels (Grade W180)",
        allergens: "Tree Nuts (Cashews)",
        storage: "Keep sealed in a cool, dry place",
        shelf_life: "6 months",
        origin: "Goa / Konkan, India",
        grade: "W180 King Whole",
        fssai_verified_date: "2026-11-15",
      },
      variants: [
        {
          id: "var_kaju_250",
          sku: "DFF-W180-250G",
          barcode: null,
          label: "250 g",
          net_weight_g: 250,
          gross_weight_g: 290,
          mrp_paise: 46000,
          price_paise: 39900,
          hsn_code: "08013220",
          gst_rate_bps: 500,
          archived: false,
        },
        {
          id: "var_kaju_500",
          sku: "DFF-W180-500G",
          barcode: null,
          label: "500 g",
          net_weight_g: 500,
          gross_weight_g: 555,
          mrp_paise: 89000,
          price_paise: 76900,
          hsn_code: "08013220",
          gst_rate_bps: 500,
          archived: false,
        },
      ],
    },
  ],
);

const inventory = new InventoryReservationService();
inventory.setStock("var_mamra_250", "loc_jaipur_hq", 42);
inventory.setStock("var_mamra_500", "loc_jaipur_hq", 18);
inventory.setStock("var_kaju_250", "loc_jaipur_hq", 64);
inventory.setStock("var_kaju_500", "loc_jaipur_hq", 31);

const courierPolicies: CourierPolicyRule[] = [
  {
    provider: "shiprocket",
    provider_service_id: "sr_bluedart_air",
    service_name: "BlueDart Air",
    enabled: false,
    priority: 1,
    cod_allowed: true,
    max_weight_g: 5000,
    max_freight_paise: 18000,
    excluded_states: [],
    excluded_pins: [],
    version: 3,
  },
  {
    provider: "shiprocket",
    provider_service_id: "sr_delhivery_surface",
    service_name: "Delhivery Surface",
    enabled: true,
    priority: 2,
    cod_allowed: true,
    max_weight_g: 10000,
    max_freight_paise: 15000,
    excluded_states: ["Assam"],
    excluded_pins: ["302099"],
    version: 2,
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
promotions.upsertRule({
  id: "promo_festive150",
  code: "FESTIVE150",
  type: "fixed",
  value: 15000,
  min_spend_paise: 120000,
  max_discount_paise: 15000,
  visibility: "public",
  stacking_group: "cart_discount",
  priority: 2,
  status: "active",
  starts_at: "2026-01-01T00:00:00Z",
  ends_at: "2027-12-31T23:59:59Z",
  max_total_uses: null,
  max_uses_per_customer: null,
  creative: { mode: "with-image", headline: "Flat ₹150 off ₹1,200+", terms: "Valid on pantry & festive packs" },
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
    async fetchQuotes({ delivery_pin }) {
      if (delivery_pin === "999999") {
        throw new Error("SHIPROCKET_SIMULATED_TIMEOUT");
      }
      return [
        {
          provider_service_id: "sr_bluedart_air",
          service_name: "BlueDart Air",
          freight_paise: 9500,
          eta_days: 2,
          cod_supported: true,
        },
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
tracking.registerParcel({
  parcel_id: "PCL-2026-00412-A",
  order_id: "DFF-2026-00412",
  carrier_name: "Delhivery Surface (Enabled DFF Policy)",
  awb_number: "DLV9845120341",
  recipient_city_state: "Jaipur, Rajasthan",
});
tracking.ingestEvent({
  parcel_id: "PCL-2026-00412-A",
  provider_event_key: "seed_ev_1",
  status: "picked_up",
  description: "Handed Over to Carrier (Manifest #MNF-118)",
  occurred_at: "2026-12-15T08:35:00Z",
});
tracking.ingestEvent({
  parcel_id: "PCL-2026-00412-A",
  provider_event_key: "seed_ev_2",
  status: "in_transit",
  description: "In Transit — Jaipur Hub",
  occurred_at: "2026-12-15T11:50:00Z",
});

const warehouse = new WarehouseFulfillmentService();
const otp = new CustomerOtpService({ secret: process.env.JWT_SECRET });
const cms = new WebsiteStudioService();
const audit = new AuditTrailService();
const pgPool = createPgPoolFromEnv();
const pgRepository = pgPool ? new DffPostgresRepository(pgPool) : undefined;

if (pgPool && pgRepository) {
  void pgPool
    .query("SELECT 1")
    .then(() => runMigrationsUp(pgPool))
    .then(() => {
      audit.attachSink(pgRepository);
      console.log("[DFFCommerce API] Connected to PostgreSQL & verified extension migrations.");
    })
    .catch(() => {
      console.log("[DFFCommerce API] PostgreSQL unavailable — running with local domain memory store.");
    });
}

const integrationHub = new IntegrationHubRegistry();
integrationHub.register(
  new ConfigurableProviderAdapter({
    provider: "razorpay",
    mode: process.env.RAZORPAY_MODE === "live" ? "live" : "sandbox",
    credentialValue: process.env.RAZORPAY_KEY_ID,
  }),
);
integrationHub.register(
  new ConfigurableProviderAdapter({
    provider: "shiprocket",
    mode: "sandbox",
    credentialValue: process.env.SHIPROCKET_EMAIL,
  }),
);
integrationHub.register(
  new ConfigurableProviderAdapter({
    provider: "msg91",
    mode: "sandbox",
    credentialValue: process.env.MSG91_AUTH_KEY,
  }),
);
integrationHub.register(
  new ConfigurableProviderAdapter({
    provider: "aisensy",
    mode: "sandbox",
    credentialValue: process.env.AISENSY_API_KEY,
  }),
);
integrationHub.register(
  new ConfigurableProviderAdapter({
    provider: "logic-erp",
    mode: process.env.LOGIC_ERP_SYNC_ENABLED === "true" ? "sandbox" : "disabled",
    credentialValue: process.env.LOGIC_ERP_API_KEY,
  }),
);

const corsOrigins = [
  ...(process.env.STORE_CORS ?? "http://localhost:3000").split(","),
  ...(process.env.ADMIN_CORS ?? "http://localhost:5173").split(","),
]
  .map((s) => s.trim())
  .filter(Boolean);

const server = createCommerceFacadeServer({
  catalogue,
  checkout,
  tracking,
  warehouse,
  promotions,
  otp,
  cms,
  integrationHub,
  audit,
  pgRepository,
  courierPolicies,
  shiprocketWebhookToken: process.env.SHIPROCKET_WEBHOOK_TOKEN ?? "local-dev-shiprocket-webhook",
  allowedCorsOrigins: corsOrigins,
});

server.listen(port, "0.0.0.0", () => {
  console.log(`[DFFCommerce API] Listening on http://0.0.0.0:${port}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => {
      if (pgPool) {
        void pgPool.end().finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
    });
  });
}
