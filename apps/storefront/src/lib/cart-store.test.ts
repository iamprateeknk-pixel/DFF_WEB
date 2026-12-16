import { describe, expect, it } from "vitest";
import {
  INITIAL_CART,
  applyCouponCode,
  calculateCartTotals,
  setVariantQuantity,
} from "./cart-store";

describe("Storefront Cart Invariants (V3-01 / V3-02 / C06)", () => {
  it("preserves existing cart lines when adding a different pack variant of the same product", () => {
    let cart = setVariantQuantity(
      INITIAL_CART,
      {
        productId: "prod_mamra_almonds",
        productSlug: "iranian-mamra-almonds",
        productName: "Iranian Mamra Almonds",
        variantId: "var_mamra_250",
        sku: "DFF-MAMRA-250G",
        packLabel: "250 g",
        netWeightG: 250,
        grossWeightG: 295,
        mrpPaise: 95000,
        unitPricePaise: 84900,
      },
      1,
    );

    cart = setVariantQuantity(
      cart,
      {
        productId: "prod_mamra_almonds",
        productSlug: "iranian-mamra-almonds",
        productName: "Iranian Mamra Almonds",
        variantId: "var_mamra_500",
        sku: "DFF-MAMRA-500G",
        packLabel: "500 g",
        netWeightG: 500,
        grossWeightG: 560,
        mrpPaise: 185000,
        unitPricePaise: 162500,
      },
      2,
    );

    expect(cart.lines).toHaveLength(2);
    const totals = calculateCartTotals(cart);
    expect(totals.itemCount).toBe(3);
    expect(totals.subtotalPaise).toBe(84900 + 162500 * 2);
  });

  it("enforces minimum spend and maximum discount cap for WELCOME10", () => {
    const cart = setVariantQuantity(
      INITIAL_CART,
      {
        productId: "prod_mamra_almonds",
        productSlug: "iranian-mamra-almonds",
        productName: "Iranian Mamra Almonds",
        variantId: "var_mamra_500",
        sku: "DFF-MAMRA-500G",
        packLabel: "500 g",
        netWeightG: 500,
        grossWeightG: 560,
        mrpPaise: 185000,
        unitPricePaise: 162500,
      },
      2, // ₹3,250.00 -> 10% would be ₹325, capped at ₹250 (25000 paise)
    );

    const applied = applyCouponCode(cart, "welcome10");
    expect(applied.error).toBeNull();
    const totals = calculateCartTotals(applied.next);
    expect(totals.couponDiscountPaise).toBe(25000);
    expect(totals.estimatedTotalPaise).toBe(300000);

    const freeship = applyCouponCode(cart, "FREESHIP");
    expect(freeship.error).toBeNull();
    expect(calculateCartTotals(freeship.next).freeShippingCoupon).toBe(true);
  });
});
