/**
 * Provider Adapter Boundaries (V1.3 Section 18).
 * Each external integration implements an isolated, independently recoverable adapter.
 */
export type ExternalProviderName =
  | "razorpay"
  | "shiprocket"
  | "shipmozo"
  | "delhivery"
  | "bluedart"
  | "amazon_in"
  | "flipkart"
  | "meesho"
  | "blinkit"
  | "swiggy_instamart"
  | "zepto"
  | "jiomart"
  | "aisensy"
  | "msg91"
  | "email"
  | "logic-erp"
  | "invexa";

export interface ProviderHealthStatus {
  provider: ExternalProviderName;
  mode: "sandbox" | "live" | "disabled";
  healthy: boolean;
  checked_at: string;
}

export interface IntegrationAdapter {
  readonly provider: ExternalProviderName;
  healthCheck(): Promise<ProviderHealthStatus>;
}

export * from "./razorpay/signature.js";
export * from "./adapters.js";
export * from "./couriers/index.js";
export * from "./invexa/index.js";
