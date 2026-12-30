import { describe, expect, it } from "vitest";
import {
  FREE_SHIPPING_THRESHOLD_PAISE,
  computeFreeShippingProgress,
  lookupIndianPinLocation,
} from "./trust-helpers";

describe("Storefront Trust & Low-Friction Checkout Helpers", () => {
  it("computes free-shipping progress accurately in integer paise", () => {
    const partial = computeFreeShippingProgress(84900);
    expect(partial.thresholdPaise).toBe(FREE_SHIPPING_THRESHOLD_PAISE);
    expect(partial.remainingPaise).toBe(65000);
    expect(partial.unlocked).toBe(false);
    expect(partial.percent).toBe(57);

    const unlocked = computeFreeShippingProgress(162500);
    expect(unlocked.remainingPaise).toBe(0);
    expect(unlocked.unlocked).toBe(true);
    expect(unlocked.percent).toBe(100);
  });

  it("auto-fills Indian City and State from exact and prefix 6-digit PIN codes", () => {
    expect(lookupIndianPinLocation("302001")).toEqual({ city: "Jaipur", state: "Rajasthan" });
    expect(lookupIndianPinLocation("342001")).toEqual({ city: "Jodhpur", state: "Rajasthan" });
    expect(lookupIndianPinLocation("400050")).toEqual({ city: "Mumbai", state: "Maharashtra" });
    expect(lookupIndianPinLocation("560102")).toEqual({ city: "Bengaluru", state: "Karnataka" });
    expect(lookupIndianPinLocation("000000")).toBeNull();
    expect(lookupIndianPinLocation("3020")).toBeNull();
  });
});
