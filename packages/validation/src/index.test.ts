import { describe, expect, it } from "vitest";
import {
  CheckoutQuoteRequestSchema,
  IndianPinSchema,
  PaiseSchema,
  formatPaiseToInr,
} from "./index.js";

describe("@dff/validation", () => {
  it("validates 6-digit Indian PIN codes and rejects invalid prefixes", () => {
    expect(IndianPinSchema.safeParse("302001").success).toBe(true);
    expect(IndianPinSchema.safeParse("002001").success).toBe(false);
    expect(IndianPinSchema.safeParse("30200").success).toBe(false);
    expect(IndianPinSchema.safeParse("30200A").success).toBe(false);
  });

  it("enforces non-negative integer paise and formats INR", () => {
    expect(PaiseSchema.safeParse(49900).success).toBe(true);
    expect(PaiseSchema.safeParse(499.5).success).toBe(false);
    expect(PaiseSchema.safeParse(-100).success).toBe(false);
    expect(formatPaiseToInr(125050)).toBe("₹1250.50");
  });

  it("validates checkout quote request payload", () => {
    const res = CheckoutQuoteRequestSchema.safeParse({
      cart_id: "cart_01",
      cart_version: 2,
      payment_preference: "prepaid",
      address: {
        recipient_name: "Aarav Sharma",
        phone: "9829012345",
        pin_code: "302001",
        city: "Jaipur",
        state: "Rajasthan",
        line1: "42 MI Road",
      },
    });
    expect(res.success).toBe(true);
  });
});
