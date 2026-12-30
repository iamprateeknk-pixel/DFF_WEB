import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const REQUIRED_OPENAPI_PATHS = [
  "/health",
  "/ready",
  "/v1/categories",
  "/v1/products",
  "/v1/products/{slug}",
  "/v1/products/{slug}/reviews",
  "/v1/search",
  "/v1/promotions/public",
  "/v1/promotions/{code}/copy",
  "/v1/cms/pages/{slug}",
  "/v1/journal",
  "/v1/redirects",
  "/v1/merchant-feed.json",
  "/v1/gifting/corporate-leads",
  "/v1/carts",
  "/v1/carts/{id}",
  "/v1/carts/{id}/merge",
  "/v1/carts/{id}/offers",
  "/v1/carts/{id}/coupons",
  "/v1/carts/{id}/coupons/{code}",
  "/v1/checkout/quote",
  "/v1/checkout/attempt",
  "/v1/payments/verify",
  "/v1/orders/{id}",
  "/v1/orders/{id}/invoice",
  "/v1/tracking/{token}",
  "/v1/auth/otp/request",
  "/v1/auth/otp/verify",
  "/v1/auth/logout",
  "/v1/account/link-identity",
  "/v1/account/profile",
  "/v1/account/addresses",
  "/v1/account/wishlist",
  "/v1/account/consent",
  "/v1/account/tickets",
  "/v1/account/privacy-requests",
  "/v1/webhooks/razorpay",
  "/v1/webhooks/shiprocket",
  "/v1/admin/overview",
  "/v1/admin/exceptions",
  "/v1/admin/catalogue",
  "/v1/admin/categories",
  "/v1/admin/products",
  "/v1/admin/products/{id}/archive",
  "/v1/admin/catalogue/csv-import",
  "/v1/admin/redirects",
  "/v1/admin/courier-policies",
  "/v1/admin/courier-policies/{id}",
  "/v1/admin/courier-policies/simulate",
  "/v1/admin/fulfillments",
  "/v1/admin/fulfillments/{id}/{stage}",
  "/v1/admin/parcels/{id}/assign",
  "/v1/admin/parcels/{id}/exception",
  "/v1/admin/returns",
  "/v1/admin/returns/{id}/disposition",
  "/v1/admin/promotions",
  "/v1/admin/promotions/{code}/publish",
  "/v1/admin/promotions/{code}/pause",
  "/v1/admin/finance",
  "/v1/admin/finance/credit-notes",
  "/v1/admin/finance/quotations",
  "/v1/admin/finance/challans",
  "/v1/admin/finance/settlements",
  "/v1/admin/finance/cod-status",
  "/v1/admin/tickets",
  "/v1/admin/tickets/{id}",
  "/v1/admin/cms/{slug}",
  "/v1/admin/cms/{slug}/draft",
  "/v1/admin/cms/{slug}/publish",
  "/v1/admin/cms/{slug}/rollback",
  "/v1/admin/journal",
  "/v1/admin/integrations/health",
  "/v1/admin/outbox",
  "/v1/admin/outbox/{id}/replay",
  "/v1/admin/audit-events",
  "/v1/admin/finance/quotations/{id}/approve",
  "/v1/admin/analytics/profit",
  "/v1/admin/abandoned-carts",
  "/v1/admin/abandoned-carts/dispatch",
  "/v1/admin/couriers/rates",
  "/v1/admin/parcels/{id}/sync-tracking",
  "/v1/admin/parcels/{id}/label",
  "/v1/admin/parcels/{id}/packing-slip",
  "/v1/webhooks/couriers/{provider}",
] as const;

describe("OpenAPI 3.1 Contract Completeness (V1.3 Section 17 & Annex 04)", () => {
  it("documents every implemented public, customer, webhook, and staff-admin route in docs/api/openapi.yaml", () => {
    const openapiPath = resolve(__dirname, "../../../../docs/api/openapi.yaml");
    const yaml = readFileSync(openapiPath, "utf8");

    expect(yaml).toContain("openapi: 3.1.0");
    expect(yaml).toContain("ErrorEnvelope:");
    expect(yaml).toContain("CheckoutQuoteResponse:");

    for (const routePath of REQUIRED_OPENAPI_PATHS) {
      expect(yaml, `Missing path in openapi.yaml: ${routePath}`).toContain(`  ${routePath}:`);
    }
  });
});
