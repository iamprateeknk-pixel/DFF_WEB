import type { CourierPolicyRule } from "@dff/contracts";
import type { StaffPrincipal } from "@dff/auth";
import { CatalogueService } from "./modules/catalogue/catalogue-service.js";
import { InventoryReservationService } from "./modules/inventory/reservation-service.js";
import { PromotionEngine } from "./modules/promotion/promotion-engine.js";
import { CheckoutPaymentService } from "./modules/checkout/checkout-service.js";
import { BrandedTrackingService } from "./modules/fulfillment/tracking-service.js";
import { WarehouseFulfillmentService } from "./modules/fulfillment/warehouse-service.js";
import { CustomerOtpService } from "./modules/crm/otp-service.js";
import { NotificationAndSupportService } from "./modules/crm/notification-support-service.js";
import { CustomerAccountAndGrowthService } from "./modules/crm/account-growth-service.js";
import { WebsiteStudioService } from "./modules/cms/website-studio-service.js";
import { FinancialDocumentService } from "./modules/taxation/financial-document-service.js";
import { LoyaltyLedgerService } from "./modules/loyalty/loyalty-ledger-service.js";
import { OmnichannelErpBoundaryService } from "./modules/omnichannel/erp-sync-service.js";
import { GrowthAnalyticsService } from "./modules/omnichannel/growth-analytics-service.js";
import { DurableOutboxWorker } from "./modules/integration-hub/outbox-worker.js";
import { AuditTrailService } from "./modules/audit/audit-service.js";
import { ConfigurableProviderAdapter, IntegrationHubRegistry } from "./integrations/adapters.js";
import { MultiCourierOrchestrator } from "./integrations/couriers/index.js";
import { InvexaBillingService } from "./integrations/invexa/index.js";
import { MarketplaceHubService } from "./modules/marketplace/index.js";
import { createStaffPrincipalResolver } from "./security/staff-auth.js";
import { createCommerceFacadeServer } from "./http/facade-server.js";
import { runMigrationsUp } from "./db/migration-runner.js";
import { createPgPoolFromEnv, DffPostgresRepository } from "./db/pg-repository.js";
import { validateCommerceEnv } from "./config/env.js";

/**
 * Runnable HTTP Entrypoint for @dff/commerce-api (port 9000 by default).
 * Enforces strict environment schema validation when NODE_ENV === "production" (Annex 05).
 */
if (process.env.NODE_ENV === "production") {
  validateCommerceEnv(process.env);
}
const port = Number(process.env.PORT ?? 9000);
const razorpaySecret = process.env.RAZORPAY_KEY_SECRET ?? "local-dev-razorpay-secret";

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
      description: "Naturally oil-rich, unbleached Mamra kernels graded by size and packed fresh.",
      food_profile: {
        ingredients: "100% Whole Mamra Almond Kernels (No added oil, salt, or preservatives).",
        allergens: "Contains Tree Nuts (Almonds). Packed in a facility handling cashews, pistachios, and walnuts.",
        storage: "Store in a cool, dry, airtight container away from direct sunlight.",
        shelf_life: "6 months from date of packaging",
        origin: "Iran (Graded & Packed in Jaipur, Rajasthan)",
        grade: "Select Bold Mamra",
        fssai_verified_date: "2026-11-15",
        manufacturer_packer: "Chirasvi Retail Pvt. Ltd., Jaipur, Rajasthan 302001",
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
        {
          id: "var_mamra_1000",
          sku: "DFF-MAMRA-1KG",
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
    {
      id: "prod_cashew_w180",
      slug: "goan-jumbo-cashews-w180",
      name: "Jumbo Whole Cashews (W180)",
      category_id: "cat_cashews",
      status: "published",
      aliases: ["kaju", "काजू", "cashew"],
      description: "King-size W180 whole ivory cashews with natural creamy crunch.",
      food_profile: {
        ingredients: "100% Whole Cashew Kernels (Grade W180).",
        allergens: "Contains Tree Nuts (Cashews).",
        storage: "Keep sealed in a cool, dry place.",
        shelf_life: "6 months from date of packaging",
        origin: "Goa / Konkan, India",
        grade: "W180 King Whole",
        fssai_verified_date: "2026-11-15",
        manufacturer_packer: "Chirasvi Retail Pvt. Ltd., Jaipur, Rajasthan 302001",
        nutrition_per_100g: { energy_kcal: 553, protein_g: 18.2, carbs_g: 30.2, fat_g: 43.8, fiber_g: 3.3 },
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
        {
          id: "var_kaju_1000",
          sku: "DFF-W180-1KG",
          barcode: null,
          label: "1 kg",
          net_weight_g: 1000,
          gross_weight_g: 1090,
          mrp_paise: 174000,
          price_paise: 149900,
          hsn_code: "08013220",
          gst_rate_bps: 500,
          archived: false,
        },
      ],
    },
    {
      id: "prod_kashmiri_walnuts",
      slug: "kashmiri-snow-white-walnut-kernels",
      name: "Kashmiri Snow-White Walnut Halves",
      category_id: "cat_walnuts",
      status: "published",
      aliases: ["akhrot", "अखरोट", "walnut"],
      description: "Light-amber, non-bitter Kashmiri walnut halves rich in plant Omega-3.",
      food_profile: {
        ingredients: "100% Kashmiri Walnut Kernels (Halves).",
        allergens: "Contains Tree Nuts (Walnuts).",
        storage: "Refrigerate after opening to preserve natural oils and prevent bitterness.",
        shelf_life: "5 months from date of packaging",
        origin: "Pulwama, Jammu & Kashmir",
        grade: "Snow-White Extra Light Halves",
        fssai_verified_date: "2026-11-15",
        manufacturer_packer: "Chirasvi Retail Pvt. Ltd., Jaipur, Rajasthan 302001",
        nutrition_per_100g: { energy_kcal: 654, protein_g: 15.2, carbs_g: 13.7, fat_g: 65.2, fiber_g: 6.7 },
      },
      variants: [
        {
          id: "var_walnut_250",
          sku: "DFF-WAL-250G",
          barcode: null,
          label: "250 g",
          net_weight_g: 250,
          gross_weight_g: 295,
          mrp_paise: 54000,
          price_paise: 46500,
          hsn_code: "08023200",
          gst_rate_bps: 500,
          archived: false,
        },
        {
          id: "var_walnut_500",
          sku: "DFF-WAL-500G",
          barcode: null,
          label: "500 g",
          net_weight_g: 500,
          gross_weight_g: 560,
          mrp_paise: 104000,
          price_paise: 89900,
          hsn_code: "08023200",
          gst_rate_bps: 500,
          archived: false,
        },
      ],
    },
    {
      id: "prod_medjool_dates",
      slug: "jumbo-medjool-dates",
      name: "Jumbo Medjool Dates",
      category_id: "cat_dates",
      status: "published",
      aliases: ["khajoor", "खजूर", "dates"],
      description: "Soft, caramel-like whole Medjool dates with zero added sugar or glucose glaze.",
      food_profile: {
        ingredients: "100% Natural Whole Medjool Dates with seed (No added sugar or syrup).",
        allergens: "Packed in a facility handling tree nuts.",
        storage: "Keep refrigerated for optimal texture and freshness.",
        shelf_life: "6 months from date of packaging",
        origin: "Jordan",
        grade: "Large / Jumbo",
        fssai_verified_date: "2026-11-15",
        manufacturer_packer: "Chirasvi Retail Pvt. Ltd., Jaipur, Rajasthan 302001",
        nutrition_per_100g: { energy_kcal: 277, protein_g: 1.8, carbs_g: 75.0, fat_g: 0.2, fiber_g: 6.7 },
      },
      variants: [
        {
          id: "var_medjool_500",
          sku: "DFF-MDJ-500G",
          barcode: null,
          label: "500 g",
          net_weight_g: 500,
          gross_weight_g: 580,
          mrp_paise: 82000,
          price_paise: 72500,
          hsn_code: "08041020",
          gst_rate_bps: 500,
          archived: false,
        },
        {
          id: "var_medjool_1000",
          sku: "DFF-MDJ-1KG",
          barcode: null,
          label: "1 kg",
          net_weight_g: 1000,
          gross_weight_g: 1120,
          mrp_paise: 158000,
          price_paise: 139900,
          hsn_code: "08041020",
          gst_rate_bps: 500,
          archived: false,
        },
      ],
    },
  ],
);

catalogue.upsertRedirect({
  from_path: "/badam",
  to_path: "/collections/almonds",
  status_code: 301,
  created_by: "system_seed",
});

catalogue.submitPurchaseLinkedReview({
  product_slug: "iranian-mamra-almonds",
  verified_order_id: "DFF-2026-00412",
  customer_display_name: "Meera R. (Jaipur)",
  rating: 5,
  title: "Crisp unbleached Mamra kernels with exact pack weight",
  comment: "Oil-rich bold kernels and clear FSSAI verification date printed on the pouch.",
  isOrderVerified: (id) => id === "DFF-2026-00412",
});

const inventory = new InventoryReservationService();
inventory.setStock("var_mamra_250", "loc_jaipur_hq", 42);
inventory.setStock("var_mamra_500", "loc_jaipur_hq", 18);
inventory.setStock("var_mamra_1000", "loc_jaipur_hq", 0);
inventory.setStock("var_kaju_250", "loc_jaipur_hq", 64);
inventory.setStock("var_kaju_500", "loc_jaipur_hq", 31);
inventory.setStock("var_kaju_1000", "loc_jaipur_hq", 9);
inventory.setStock("var_walnut_250", "loc_jaipur_hq", 27);
inventory.setStock("var_walnut_500", "loc_jaipur_hq", 14);
inventory.setStock("var_medjool_500", "loc_jaipur_hq", 22);
inventory.setStock("var_medjool_1000", "loc_jaipur_hq", 11);

const courierPolicies: CourierPolicyRule[] = [
  {
    provider: "shiprocket",
    provider_service_id: "sr_bluedart_air",
    service_name: "Shiprocket • BlueDart Air",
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
    provider: "bluedart",
    provider_service_id: "bd_direct_apex_air",
    service_name: "Blue Dart Direct Apex Air",
    enabled: true,
    priority: 2,
    cod_allowed: true,
    max_weight_g: 10000,
    max_freight_paise: 18000,
    excluded_states: [],
    excluded_pins: ["302099"],
    version: 1,
  },
  {
    provider: "delhivery",
    provider_service_id: "dlv_direct_surface",
    service_name: "Delhivery Direct Surface",
    enabled: true,
    priority: 3,
    cod_allowed: true,
    max_weight_g: 10000,
    max_freight_paise: 15000,
    excluded_states: ["Assam"],
    excluded_pins: ["302099"],
    version: 1,
  },
  {
    provider: "shipmozo",
    provider_service_id: "smz_priority_air",
    service_name: "Shipmozo • Priority Air",
    enabled: true,
    priority: 4,
    cod_allowed: true,
    max_weight_g: 10000,
    max_freight_paise: 15000,
    excluded_states: [],
    excluded_pins: ["302099"],
    version: 1,
  },
  {
    provider: "shiprocket",
    provider_service_id: "sr_delhivery_surface",
    service_name: "Shiprocket • Delhivery Surface",
    enabled: true,
    priority: 5,
    cod_allowed: true,
    max_weight_g: 10000,
    max_freight_paise: 15000,
    excluded_states: ["Assam"],
    excluded_pins: ["302099"],
    version: 2,
  },
  {
    provider: "shipmozo",
    provider_service_id: "smz_surface_saver",
    service_name: "Shipmozo • Surface Saver",
    enabled: true,
    priority: 6,
    cod_allowed: true,
    max_weight_g: 10000,
    max_freight_paise: 12000,
    excluded_states: [],
    excluded_pins: ["302099"],
    version: 1,
  },
  {
    provider: "shiprocket",
    provider_service_id: "sr_xpressbees",
    service_name: "Shiprocket • XpressBees Standard",
    enabled: true,
    priority: 7,
    cod_allowed: false,
    max_weight_g: 2500,
    max_freight_paise: 10000,
    excluded_states: [],
    excluded_pins: [],
    version: 1,
  },
];

const courierOrchestrator = new MultiCourierOrchestrator();

const promotions = new PromotionEngine();
promotions.upsertRule({
  id: "promo_welcome10",
  code: "WELCOME10",
  type: "percentage",
  value: 1000,
  min_spend_paise: 50000,
  max_discount_paise: 25000,
  visibility: "public",
  placements: ["homepage", "cart", "checkout"],
  stacking_group: "cart_discount",
  priority: 1,
  status: "active",
  starts_at: "2026-01-01T00:00:00Z",
  ends_at: "2027-12-31T23:59:59Z",
  max_total_uses: null,
  max_uses_per_customer: 1,
  creative: {
    mode: "text-only",
    headline: "10% off your first order (up to ₹250)",
    terms: "Valid on carts ₹500 and above. Server-validated in integer paise at cart & checkout.",
    bg_hex: "#EFE3CB",
    text_hex: "#020515",
  },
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
  placements: ["homepage", "cart", "category"],
  stacking_group: "cart_discount",
  priority: 2,
  status: "active",
  starts_at: "2026-01-01T00:00:00Z",
  ends_at: "2027-12-31T23:59:59Z",
  max_total_uses: null,
  max_uses_per_customer: null,
  creative: {
    mode: "with-image",
    headline: "Flat ₹150 off Festive & Pantry Packs",
    terms: "Valid on orders ₹1,200+. Terms remain readable text; never baked solely into images.",
    alt_text: "Jaipur & Jodhpur Harvest Gifting Edition",
    focal_point_x: 50,
    focal_point_y: 45,
    crop_desktop: "16:5",
    crop_mobile: "4:3",
    bg_hex: "#EFE3CB",
    text_hex: "#020515",
  },
  version: 1,
});
promotions.upsertRule({
  id: "promo_freeship",
  code: "FREESHIP",
  type: "free_shipping",
  value: 0,
  min_spend_paise: 49900,
  max_discount_paise: null,
  visibility: "public",
  placements: ["cart", "checkout"],
  stacking_group: "shipping_discount",
  priority: 3,
  status: "active",
  starts_at: "2026-01-01T00:00:00Z",
  ends_at: "2027-12-31T23:59:59Z",
  max_total_uses: null,
  max_uses_per_customer: null,
  creative: {
    mode: "text-only",
    headline: "Free Delivery on Orders ₹499+",
    terms: "Waives standard ₹65 delivery fee after PIN serviceability check.",
    bg_hex: "#FAF8F2",
    text_hex: "#020515",
  },
  version: 1,
});

const checkout = new CheckoutPaymentService({
  pickupPin: process.env.SHIPROCKET_DEFAULT_PICKUP_PIN ?? "302001",
  freeShippingThresholdPaise: 149900,
  flatShippingPaise: 6500,
  codFeePaise: 4000,
  quoteTtlMs: 10 * 60 * 1000,
  razorpaySecret,
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET ?? "local-dev-webhook-secret",
  shiprocket: courierOrchestrator,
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
  estimated_delivery_date: "2026-12-17",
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
warehouse.createTask({
  order_id: "DFF-2026-8841",
  location_id: "loc_jaipur_hq",
  expected_sku: "DFF-MAMRA-500G",
  expected_qty: 1,
});

const finance = new FinancialDocumentService();
finance.issueGstInvoice({
  order_id: "DFF-2026-00412",
  fiscal_year: "FY26-27",
  seller_state_code: "08",
  buyer_state_code: "08",
  lines: [
    {
      sku: "DFF-MAMRA-500G",
      hsn_code: "08021200",
      quantity: 1,
      unit_price_paise: 162500,
      discount_paise: 0,
      gst_rate_bps: 500,
      price_includes_tax: true,
    },
  ],
});

const loyalty = new LoyaltyLedgerService();
const support = new NotificationAndSupportService();
support.openSupportTicket({
  order_id: "DFF-2026-00412",
  customer_id: "cust_seed_aarav",
  category: "delivery_delay",
  subject: "Request afternoon delivery slot in Jaipur",
});

const accounts = new CustomerAccountAndGrowthService({
  sessionSecret: process.env.JWT_SECRET,
  seedArticles: [
    {
      id: "jrn_mamra_vs_california",
      slug: "mamra-vs-california-almonds",
      title: "Mamra vs. California Almonds: Oil Content, Grading & Honest Pricing",
      author: "DFF Quality & Grading Desk",
      reviewed_at: "2026-11-15",
      summary:
        "How kernel shape, natural oil content, and per-100g unit pricing help buyers compare almond grades transparently.",
      body_markdown:
        "Iranian Mamra almonds are cultivated organically along mountain valleys and retain higher natural monounsaturated oils than irrigated sweet almonds. Always compare per-100g pricing and unbleached skin texture.",
      related_product_slugs: ["iranian-mamra-almonds"],
      faqs: [
        {
          question: "Should Mamra almonds be soaked overnight?",
          answer: "Soaking 5–6 Mamra kernels overnight softens the skin and aids digestion, though they can also be eaten raw.",
        },
      ],
      status: "published",
      updated_at: "2026-11-15T10:00:00Z",
    },
    {
      id: "jrn_walnut_cold_storage",
      slug: "refrigerating-kashmiri-walnuts",
      title: "Why We Recommend Refrigerating Kashmiri Walnut Halves After Opening",
      author: "DFF Quality & Grading Desk",
      reviewed_at: "2026-11-15",
      summary:
        "Walnuts contain delicate polyunsaturated Omega-3 oils; airtight cold storage prevents rancidity and preserves light-amber crunch.",
      body_markdown:
        "Unlike roasted nuts, raw snow-white Kashmiri walnut halves are rich in plant ALA Omega-3 fatty acids that oxidize in warm kitchens. Store opened packs in an airtight glass jar in the refrigerator.",
      related_product_slugs: ["kashmiri-snow-white-walnut-kernels"],
      faqs: [
        {
          question: "How long do walnut kernels stay fresh when refrigerated?",
          answer: "Up to 5 months from packaging when sealed airtight away from moisture and strong food odors.",
        },
      ],
      status: "published",
      updated_at: "2026-11-15T10:00:00Z",
    },
    {
      id: "jrn_net_vs_gross_weight",
      slug: "net-weight-vs-gross-shipping-weight",
      title: "Reading Dry Fruit Labels: Net Weight vs. Gross Shipping Weight & FSSAI Dates",
      author: "DFF Food Safety & Compliance Desk",
      reviewed_at: "2026-11-15",
      summary:
        "Every Dry Fruit Farm pack separates edible net weight from gross shipping weight so you know exactly what you pay for.",
      body_markdown:
        "Per-100g pricing on Dry Fruit Farm is always computed strictly against edible net weight—never including pouch, oxygen absorber, or outer corrugated carton weight.",
      related_product_slugs: ["goan-jumbo-cashews-w180", "jumbo-medjool-dates"],
      faqs: [
        {
          question: "Why is gross weight shown at checkout?",
          answer: "Carriers calculate freight slabs using packed gross shipment weight, whereas unit food price uses edible net weight.",
        },
      ],
      status: "published",
      updated_at: "2026-11-15T10:00:00Z",
    },
  ],
});

const otp = new CustomerOtpService({ secret: process.env.JWT_SECRET });
const cms = new WebsiteStudioService();
const seedStaffOwner: StaffPrincipal = {
  id: "staff_owner_seed",
  realm: "staff",
  roles: ["owner"],
  allowedLocationIds: "*",
  mfaVerified: true,
};
const homeDraft = cms.createDraft(seedStaffOwner, "home", [
  {
    id: "blk_ann_1",
    type: "announcement",
    props: {
      text: "Chirasvi Retail Pvt. Ltd. • Dry Fruit Farm — Transparent per-100g pricing & verified checkout delivery (no PIN gate on browsing)",
    },
  },
  {
    id: "blk_hero_1",
    type: "hero",
    props: {
      eyebrow: "Modern Heritage Commerce V3 • Chirasvi Retail Pvt. Ltd.",
      headline: "Graded Dry Fruits & Nuts — Honest Pack Weights, Clear Per-100g Pricing",
      subheadline:
        "Browse every pack size and nutrition disclosure freely without PIN pop-ups or forced login. Delivery serviceability and exact fees verify automatically at checkout.",
    },
  },
]);
cms.approveAndPublish(seedStaffOwner, "home", homeDraft.version_id);

const erpBoundary = new OmnichannelErpBoundaryService();
erpBoundary.recordVerifiedPurchase({
  order_id: "DFF-2026-00412",
  gross_paise: 162500,
  discount_paise: 0,
});
const growthAnalytics = new GrowthAnalyticsService();
growthAnalytics.recordOrderProfit({
  order_id: "DFF-2026-00412",
  gross_merchandise_excl_tax_paise: 154762,
  discount_paise: 0,
  cogs_paise: 89500,
  packaging_paise: 3500,
  freight_paise: 6500,
  gateway_fee_paise: 3250,
  ad_cost_paise: 4500,
});
growthAnalytics.registerAbandonedCart({
  cart_id: "cart_abn_consent_1",
  customer_id: "cust_seed_aarav",
  subtotal_paise: 162500,
  abandoned_at_ms: Date.now() - 3 * 60 * 60 * 1000,
  marketing_consented: true,
});
growthAnalytics.registerAbandonedCart({
  cart_id: "cart_abn_optout_2",
  customer_id: "cust_seed_optout",
  subtotal_paise: 84900,
  abandoned_at_ms: Date.now() - 2 * 60 * 60 * 1000,
  marketing_consented: false,
});

const outbox = new DurableOutboxWorker();
const audit = new AuditTrailService();
const invexaBilling = new InvexaBillingService({
  // Section 2: Separate switch for billing — NEVER tie to LOGIC_ERP_SYNC_ENABLED / INVEXA_SYNC_ENABLED!
  billingEnabled: process.env.INVEXA_BILLING_ENABLED === "true",
  invexaUrl: process.env.INVEXA_URL,
  invexaKey: process.env.INVEXA_KEY,
  outbox,
});
// Section 3 & Test #12: Legacy orders already invoiced by website stay with website forever!
invexaBilling.markLegacyWebsiteOrder("DFF-2026-00412");

const marketplaceHub = new MarketplaceHubService({
  catalogue,
  inventory,
  finance,
  warehouse,
  outbox,
});

// Seed Master SKU <-> Marketplace Listing mappings (ASIN, FSN, Meesho ID, Blinkit/Instamart/Zepto EAN)
const seedMarketplaceListings: Array<{
  channel:
    | "amazon_in"
    | "flipkart"
    | "meesho"
    | "blinkit"
    | "swiggy_instamart"
    | "zepto"
    | "jiomart";
  internal_sku: string;
  external_listing_id: string;
  channel_price_paise?: number;
}> = [
  { channel: "amazon_in", internal_sku: "DFF-MAMRA-250G", external_listing_id: "B0DFFMAM250", channel_price_paise: 87900 },
  { channel: "amazon_in", internal_sku: "DFF-MAMRA-500G", external_listing_id: "B0DFFMAM500", channel_price_paise: 169900 },
  { channel: "amazon_in", internal_sku: "DFF-W180-500G", external_listing_id: "B0DFFKAJ500", channel_price_paise: 79900 },
  { channel: "flipkart", internal_sku: "DFF-MAMRA-500G", external_listing_id: "NUTFK8842MAM5", channel_price_paise: 168900 },
  { channel: "flipkart", internal_sku: "DFF-W180-250G", external_listing_id: "NUTFK8842KAJ2", channel_price_paise: 41900 },
  { channel: "flipkart", internal_sku: "DFF-W180-500G", external_listing_id: "NUTFK8842KAJ5", channel_price_paise: 78900 },
  { channel: "meesho", internal_sku: "DFF-WAL-250G", external_listing_id: "MSH-CAT-44109", channel_price_paise: 47900 },
  { channel: "meesho", internal_sku: "DFF-W180-250G", external_listing_id: "MSH-CAT-44110", channel_price_paise: 40900 },
  { channel: "blinkit", internal_sku: "DFF-MAMRA-250G", external_listing_id: "BLK-ITM-55012", channel_price_paise: 84900 },
  { channel: "blinkit", internal_sku: "DFF-W180-250G", external_listing_id: "BLK-ITM-55018", channel_price_paise: 39900 },
  { channel: "swiggy_instamart", internal_sku: "DFF-MAMRA-250G", external_listing_id: "INSTA-91024", channel_price_paise: 84900 },
  { channel: "swiggy_instamart", internal_sku: "DFF-WAL-250G", external_listing_id: "INSTA-91031", channel_price_paise: 46500 },
  { channel: "zepto", internal_sku: "DFF-W180-250G", external_listing_id: "ZEP-SKU-77401", channel_price_paise: 39900 },
  { channel: "zepto", internal_sku: "DFF-MDJ-500G", external_listing_id: "ZEP-SKU-77408", channel_price_paise: 72500 },
  { channel: "jiomart", internal_sku: "DFF-MDJ-500G", external_listing_id: "JIO-49382011", channel_price_paise: 74900 },
];
for (const m of seedMarketplaceListings) {
  marketplaceHub.upsertListing(m);
}
void marketplaceHub.syncStockAcrossChannels({ trigger_reason: "initial_boot_sync" });

// Seed realistic live B2C Marketplace Orders & Quick-Commerce B2B Purchase Orders
const seedAmz = marketplaceHub.ingestOrderOrPo({
  channel: "amazon_in",
  draft: {
    external_order_id: "408-7392814-1204512",
    order_type: "b2c_order",
    payment_mode: "prepaid",
    buyer_name: "Priya Deshmukh",
    buyer_gstin: null,
    buyer_state_code: "27",
    dark_store_or_city: "Pune, MH 411004",
    shipping_address_line: "Flat 502, Kothrud Greens, Pune, Maharashtra 411038",
    sla_hours: 20,
    items: [{ internal_sku: "DFF-MAMRA-250G", quantity: 2 }],
  },
});
if (seedAmz.ok) {
  void marketplaceHub.acceptAndReserveOrder(seedAmz.order.id).then(() => {
    marketplaceHub.packOrderOrPo(seedAmz.order.id, {
      batch_lot: "LOT-MAM-2026-Q4",
      expiry_iso: "2027-07-15T00:00:00.000Z",
      remaining_shelf_life_pct: 91,
      actor_id: "staff_warehouse_seed",
    });
    marketplaceHub.generateGstInvoiceForOrder(seedAmz.order.id);
    marketplaceHub.dispatchOrderOrPo(seedAmz.order.id);
    marketplaceHub.completeDeliveryOrGrn(seedAmz.order.id, { actor_id: "staff_warehouse_seed" });
    const latestAmz = marketplaceHub.getOrder(seedAmz.order.id)!;
    marketplaceHub.recordSettlement({
      channel: "amazon_in",
      settlement_batch_id: "AMZ-NEFT-2026-W52",
      external_order_id: latestAmz.external_order_id,
      settled_net_paise: latestAmz.expected_net_payout_paise,
      bank_utr: "HDFCN26364908112",
    });
  });
}

const seedFlipkart = marketplaceHub.ingestOrderOrPo({
  channel: "flipkart",
  draft: {
    external_order_id: "OD331948271625",
    order_type: "b2c_order",
    payment_mode: "prepaid",
    buyer_name: "Ankit Sharma",
    buyer_gstin: null,
    buyer_state_code: "08",
    dark_store_or_city: "Jaipur, RJ 302018",
    shipping_address_line: "B-21, Malviya Nagar, Jaipur, Rajasthan 302017",
    sla_hours: 18,
    items: [{ internal_sku: "DFF-W180-250G", quantity: 2 }],
  },
});
if (seedFlipkart.ok) {
  void marketplaceHub.acceptAndReserveOrder(seedFlipkart.order.id).then(() => {
    marketplaceHub.packOrderOrPo(seedFlipkart.order.id, {
      batch_lot: "LOT-KAJ-2026-Q4",
      expiry_iso: "2027-07-20T00:00:00.000Z",
      remaining_shelf_life_pct: 92,
      actor_id: "staff_warehouse_seed",
    });
    marketplaceHub.generateGstInvoiceForOrder(seedFlipkart.order.id);
    const latestFk = marketplaceHub.getOrder(seedFlipkart.order.id)!;
    // Intentional ₹45 overcharge variance to showcase settlement exception detection
    marketplaceHub.recordSettlement({
      channel: "flipkart",
      settlement_batch_id: "FK-PAY-2026-8812",
      external_order_id: latestFk.external_order_id,
      settled_net_paise: Math.max(0, latestFk.expected_net_payout_paise - 4500),
      bank_utr: "ICICR26364771004",
    });
  });
}

const seedMeesho = marketplaceHub.ingestOrderOrPo({
  channel: "meesho",
  draft: {
    external_order_id: "MSH-99284104",
    order_type: "b2c_order",
    payment_mode: "cod",
    buyer_name: "Sunita Yadav",
    buyer_gstin: null,
    buyer_state_code: "09",
    dark_store_or_city: "Agra, UP 282002",
    shipping_address_line: "45 Kamla Nagar, Agra, Uttar Pradesh 282005",
    sla_hours: 30,
    items: [{ internal_sku: "DFF-WAL-250G", quantity: 1 }],
  },
});
if (seedMeesho.ok) {
  marketplaceHub.logMarketplaceReturn({
    marketplace_order_id: seedMeesho.order.id,
    internal_sku: "DFF-WAL-250G",
    quantity: 1,
    return_type: "rto",
    claim_ref: "MSH-RTO-7721",
    issue_credit_note: false,
    actor_id: "staff_warehouse_seed",
    notes: "Customer unreachable COD RTO — quarantined for seal & moisture check before any disposition.",
  });
}

// Seed fresh Quick-Commerce B2B POs ready for Accept -> FEFO Pack (>=75%) -> B2B GST Invoice -> ASN/GRN!
marketplaceHub.ingestOrderOrPo({
  channel: "blinkit",
  draft: {
    external_order_id: "BLK-PO-2026-8841",
    order_type: "b2b_po",
    payment_mode: "b2b_credit_30d",
    buyer_name: "Blink Commerce Private Limited (Jaipur Feeder Hub)",
    buyer_gstin: "08AAICB7214N1Z4",
    buyer_state_code: "08",
    dark_store_or_city: "Blinkit Sitapura Mother Hub, Jaipur",
    shipping_address_line: "Plot E-412, Sitapura Industrial Area, Jaipur, RJ 302022",
    sla_hours: 36,
    appointment_slot: "Tomorrow 10:00–12:00 IST (Dock B2)",
    items: [
      { internal_sku: "DFF-MAMRA-250G", quantity: 4 },
      { internal_sku: "DFF-W180-250G", quantity: 6 },
    ],
  },
});

const seedZepto = marketplaceHub.ingestOrderOrPo({
  channel: "zepto",
  draft: {
    external_order_id: "ZEP-PO-2026-4412",
    order_type: "b2b_po",
    payment_mode: "b2b_credit_30d",
    buyer_name: "Kiranakart Technologies Pvt Ltd (Zepto NCR)",
    buyer_gstin: "07AAICK4821D1Z2",
    buyer_state_code: "07",
    dark_store_or_city: "Zepto Okhla Phase III Mother Hub, Delhi",
    shipping_address_line: "Warehouse 19, Okhla Phase III, New Delhi 110020",
    sla_hours: 28,
    appointment_slot: "Tomorrow 11:00–13:00 IST (Gate 3)",
    items: [{ internal_sku: "DFF-MDJ-500G", quantity: 4 }],
  },
});
if (seedZepto.ok) {
  void marketplaceHub.acceptAndReserveOrder(seedZepto.order.id).then(() => {
    marketplaceHub.packOrderOrPo(seedZepto.order.id, {
      batch_lot: "LOT-MDJ-2026-Q4",
      expiry_iso: "2027-07-30T00:00:00.000Z",
      remaining_shelf_life_pct: 90,
      actor_id: "staff_warehouse_seed",
    });
    marketplaceHub.generateGstInvoiceForOrder(seedZepto.order.id);
    marketplaceHub.dispatchOrderOrPo(seedZepto.order.id);
  });
}

marketplaceHub.ingestOrderOrPo({
  channel: "swiggy_instamart",
  draft: {
    external_order_id: "INSTA-PO-2026-7731",
    order_type: "b2b_po",
    payment_mode: "b2b_credit_30d",
    buyer_name: "Scootsy Logistics Pvt Ltd (Swiggy Instamart)",
    buyer_gstin: "06AABCS9123K1Z8",
    buyer_state_code: "06",
    dark_store_or_city: "Instamart Gurugram Central FC",
    shipping_address_line: "Khasra 44, Bilaspur Chowk Logistics Park, Gurugram, HR 122413",
    sla_hours: 40,
    appointment_slot: "Tomorrow 14:00–16:00 IST (Bay 05)",
    items: [{ internal_sku: "DFF-WAL-250G", quantity: 4 }],
  },
});

const pgPool = createPgPoolFromEnv();
const pgRepository = pgPool ? new DffPostgresRepository(pgPool) : undefined;

if (pgPool && pgRepository) {
  void pgPool
    .query("SELECT 1")
    .then(() => runMigrationsUp(pgPool))
    .then(async () => {
      audit.attachSink(pgRepository);
      invexaBilling.attachPersistence(pgRepository);
      // Ensure parent channel rows exist in dff_marketplace_channel before hydrating/writing child tables
      await Promise.all(
        marketplaceHub.listChannels().map((ch) => pgRepository.upsertMarketplaceChannel(ch)),
      );
      marketplaceHub.attachPersistence(pgRepository);
      const [
        persistedParcels,
        persistedReturns,
        persistedMpChannels,
        persistedMpOrders,
        persistedMpSettlements,
        persistedMpReturns,
      ] = await Promise.all([
        pgRepository.listInvexaParcelBillings(),
        pgRepository.listInvexaReturnBillings(),
        pgRepository.listMarketplaceChannels(),
        pgRepository.listMarketplaceOrders(),
        pgRepository.listMarketplaceSettlements(),
        pgRepository.listMarketplaceReturns(),
      ]);
      invexaBilling.hydrateFromPersistence({
        parcels: persistedParcels,
        returns: persistedReturns,
      });
      marketplaceHub.hydrateFromPersistence({
        channels: persistedMpChannels,
        orders: persistedMpOrders,
        settlements: persistedMpSettlements,
        returns: persistedMpReturns,
      });
      console.log(
        `[DFFCommerce API] Connected to PostgreSQL, verified migrations 0001..0004 & hydrated ${persistedParcels.length} Invexa parcel(s), ${persistedReturns.length} Invexa return(s), ${persistedMpOrders.length} Marketplace order(s).`,
      );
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
    mode: courierOrchestrator.getAdapter("shiprocket")?.isLiveConfigured() ? "live" : "sandbox",
    credentialValue: process.env.SHIPROCKET_EMAIL,
  }),
);
integrationHub.register(
  new ConfigurableProviderAdapter({
    provider: "shipmozo",
    mode: courierOrchestrator.getAdapter("shipmozo")?.isLiveConfigured() ? "live" : "sandbox",
    credentialValue: process.env.SHIPMOZO_PUBLIC_KEY,
  }),
);
integrationHub.register(
  new ConfigurableProviderAdapter({
    provider: "delhivery",
    mode: courierOrchestrator.getAdapter("delhivery")?.isLiveConfigured() ? "live" : "sandbox",
    credentialValue: process.env.DELHIVERY_API_TOKEN,
  }),
);
integrationHub.register(
  new ConfigurableProviderAdapter({
    provider: "bluedart",
    mode: courierOrchestrator.getAdapter("bluedart")?.isLiveConfigured() ? "live" : "sandbox",
    credentialValue: process.env.BLUEDART_LICENCE_KEY,
  }),
);
for (const mpCh of marketplaceHub.listChannels()) {
  integrationHub.register(
    new ConfigurableProviderAdapter({
      provider: mpCh.channel,
      mode: mpCh.mode,
      credentialValue: mpCh.configured ? mpCh.masked_credential : undefined,
    }),
  );
}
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
integrationHub.register(
  new ConfigurableProviderAdapter({
    provider: "invexa",
    mode:
      invexaBilling.getMode() === "live"
        ? "live"
        : invexaBilling.getMode() === "mock"
          ? "sandbox"
          : "disabled",
    credentialValue: process.env.INVEXA_KEY,
  }),
);

const corsOrigins = [
  ...(process.env.STORE_CORS ?? "http://localhost:3000,http://127.0.0.1:3000").split(","),
  ...(process.env.ADMIN_CORS ?? "http://localhost:5173,http://127.0.0.1:5173").split(","),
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
  inventory,
  finance,
  loyalty,
  support,
  accounts,
  erpBoundary,
  growthAnalytics,
  outbox,
  audit,
  pgRepository,
  courierOrchestrator,
  marketplaceHub,
  invexaBilling,
  courierPolicies,
  shiprocketWebhookToken: process.env.SHIPROCKET_WEBHOOK_TOKEN ?? "local-dev-shiprocket-webhook",
  razorpaySandboxSecret: razorpaySecret,
  allowSandboxOtpPreview: process.env.NODE_ENV !== "production" && !process.env.MSG91_AUTH_KEY,
  allowedCorsOrigins: corsOrigins,
  resolveStaffPrincipal: createStaffPrincipalResolver({
    secret: process.env.JWT_SECRET ?? "local-dev-staff-token-secret",
    allowSandboxHeaders: process.env.NODE_ENV !== "production",
  }),
});

server.listen(port, "0.0.0.0", () => {
  console.log(`[DFFCommerce API] Listening on http://0.0.0.0:${port}`);
});

// Guide v3 Section 9: Automatic periodic retry sweep for failed Invexa shipments (10s..30m up to 6h -> DLQ)
const invexaRetryTimer = setInterval(() => {
  void invexaBilling.processDueRetries(Date.now()).catch(() => undefined);
}, 15_000);
invexaRetryTimer.unref();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    clearInterval(invexaRetryTimer);
    server.close(() => {
      if (pgPool) {
        void pgPool.end().finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
    });
  });
}
