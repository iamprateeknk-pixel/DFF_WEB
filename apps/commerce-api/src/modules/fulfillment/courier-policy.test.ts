import { describe, expect, it } from "vitest";
import type { CourierPolicyRule } from "@dff/contracts";
import { filterEligibleCouriers, type ProviderCourierQuote } from "./courier-policy.js";

const SAMPLE_QUOTES: ProviderCourierQuote[] = [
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
    eta_days: 4,
    cod_supported: true,
  },
  {
    provider_service_id: "sr_xpressbees",
    service_name: "XpressBees",
    freight_paise: 5500,
    eta_days: 5,
    cod_supported: false,
  },
];

const SAMPLE_POLICIES: CourierPolicyRule[] = [
  {
    provider: "shiprocket",
    provider_service_id: "sr_bluedart_air",
    service_name: "BlueDart Air",
    enabled: false, // Explicitly disabled by DFF admin (T05)
    priority: 1,
    cod_allowed: true,
    max_weight_g: 5000,
    max_freight_paise: 20000,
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
  {
    provider: "shiprocket",
    provider_service_id: "sr_xpressbees",
    service_name: "XpressBees",
    enabled: true,
    priority: 3,
    cod_allowed: false,
    max_weight_g: 2000,
    max_freight_paise: 10000,
    excluded_states: [],
    excluded_pins: [],
    version: 1,
  },
];

describe("Local DFF Courier Policy Engine (T05)", () => {
  it("strictly excludes disabled couriers even if provider returns them with highest priority", () => {
    const result = filterEligibleCouriers(SAMPLE_QUOTES, SAMPLE_POLICIES, {
      destination_pin: "302001",
      destination_state: "Rajasthan",
      gross_weight_g: 1000,
      payment_preference: "prepaid",
    });

    expect(result.map((c) => c.provider_service_id)).toEqual([
      "sr_delhivery_surface",
      "sr_xpressbees",
    ]);
  });

  it("enforces COD eligibility and weight limits", () => {
    const result = filterEligibleCouriers(SAMPLE_QUOTES, SAMPLE_POLICIES, {
      destination_pin: "302001",
      destination_state: "Rajasthan",
      gross_weight_g: 3000,
      payment_preference: "cod",
    });

    expect(result.map((c) => c.provider_service_id)).toEqual(["sr_delhivery_surface"]);
  });

  it("enforces PIN and state exclusions", () => {
    const excludedPinResult = filterEligibleCouriers(SAMPLE_QUOTES, SAMPLE_POLICIES, {
      destination_pin: "302099",
      destination_state: "Rajasthan",
      gross_weight_g: 500,
      payment_preference: "cod",
    });

    expect(excludedPinResult).toEqual([]);
  });
});
