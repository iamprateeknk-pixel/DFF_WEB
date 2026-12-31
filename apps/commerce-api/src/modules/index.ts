/**
 * DFF Custom Backend Domain Registry (V1.3 Section 15).
 * Modules implemented incrementally across Phases 2–7 as Medusa v2 extensions.
 */
export const DFF_BACKEND_MODULES = [
  "cms",
  "gifting",
  "fulfillment",
  "taxation",
  "crm",
  "loyalty",
  "omnichannel",
  "marketplace",
] as const;

export type DffBackendModule = (typeof DFF_BACKEND_MODULES)[number];

export * from "./fulfillment/courier-policy.js";
export * from "./taxation/gst-snapshot.js";
export * from "./promotion/discount-allocator.js";
export * from "./promotion/promotion-engine.js";
export * from "./catalogue/catalogue-service.js";
export * from "./inventory/reservation-service.js";
export * from "./crm/otp-service.js";
export * from "./cms/website-studio-service.js";
export * from "./checkout/checkout-service.js";
export * from "./fulfillment/warehouse-service.js";
export * from "./taxation/financial-document-service.js";
export * from "./fulfillment/tracking-service.js";
export * from "./crm/notification-support-service.js";
export * from "./loyalty/loyalty-ledger-service.js";
export * from "./gifting/gifting-service.js";
export * from "./omnichannel/erp-sync-service.js";
export * from "./integration-hub/outbox-worker.js";
export * from "./catalogue/csv-import.js";
export * from "./audit/audit-service.js";
export * from "./crm/account-growth-service.js";
export * from "./omnichannel/growth-analytics-service.js";
export * from "./marketplace/index.js";
