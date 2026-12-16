export interface CartLine {
  productId: string;
  productSlug: string;
  productName: string;
  variantId: string;
  sku: string;
  packLabel: string;
  netWeightG: number;
  grossWeightG: number;
  mrpPaise: number;
  unitPricePaise: number;
  quantity: number;
}

export interface CartState {
  lines: CartLine[];
  couponCode: string | null;
  version: number;
}

export interface CartTotals {
  itemCount: number;
  mrpTotalPaise: number;
  subtotalPaise: number;
  mrpSavingsPaise: number;
  couponDiscountPaise: number;
  freeShippingCoupon: boolean;
  estimatedTotalPaise: number;
  grossWeightG: number;
}

export const INITIAL_CART: CartState = {
  lines: [],
  couponCode: null,
  version: 1,
};

/**
 * Pure reducer preserving existing cart lines when a shopper switches variants (V3-02).
 * Each variantId is tracked independently as its own line item.
 */
export function setVariantQuantity(
  state: CartState,
  lineTemplate: Omit<CartLine, "quantity">,
  nextQty: number,
): CartState {
  const clamped = Math.max(0, Math.floor(nextQty));
  const existingIndex = state.lines.findIndex((l) => l.variantId === lineTemplate.variantId);

  let nextLines: CartLine[];
  if (clamped === 0) {
    nextLines = state.lines.filter((l) => l.variantId !== lineTemplate.variantId);
  } else if (existingIndex >= 0) {
    nextLines = state.lines.map((l, idx) =>
      idx === existingIndex ? { ...l, quantity: clamped } : l,
    );
  } else {
    nextLines = [...state.lines, { ...lineTemplate, quantity: clamped }];
  }

  return {
    ...state,
    lines: nextLines,
    version: state.version + 1,
  };
}

export function applyCouponCode(
  state: CartState,
  rawCode: string,
): { next: CartState; error: string | null } {
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) {
    return { next: { ...state, couponCode: null, version: state.version + 1 }, error: null };
  }

  const totals = calculateCartTotals({ ...state, couponCode: null });

  if (normalized === "WELCOME10") {
    if (totals.subtotalPaise < 50000) {
      return {
        next: state,
        error: "WELCOME10 requires a minimum subtotal of ₹500.00.",
      };
    }
    return {
      next: { ...state, couponCode: "WELCOME10", version: state.version + 1 },
      error: null,
    };
  }

  if (normalized === "FESTIVE150") {
    if (totals.subtotalPaise < 120000) {
      return {
        next: state,
        error: "FESTIVE150 requires a minimum subtotal of ₹1,200.00.",
      };
    }
    return {
      next: { ...state, couponCode: "FESTIVE150", version: state.version + 1 },
      error: null,
    };
  }

  if (normalized === "FREESHIP") {
    if (totals.subtotalPaise < 49900) {
      return {
        next: state,
        error: "FREESHIP requires a minimum subtotal of ₹499.00.",
      };
    }
    return {
      next: { ...state, couponCode: "FREESHIP", version: state.version + 1 },
      error: null,
    };
  }

  return {
    next: state,
    error: "Coupon code is not valid or not eligible for this cart.",
  };
}

export function calculateCartTotals(state: CartState): CartTotals {
  const itemCount = state.lines.reduce((sum, l) => sum + l.quantity, 0);
  const mrpTotalPaise = state.lines.reduce((sum, l) => sum + l.mrpPaise * l.quantity, 0);
  const subtotalPaise = state.lines.reduce((sum, l) => sum + l.unitPricePaise * l.quantity, 0);
  const mrpSavingsPaise = Math.max(0, mrpTotalPaise - subtotalPaise);
  const grossWeightG = state.lines.reduce((sum, l) => sum + l.grossWeightG * l.quantity, 0);

  let couponDiscountPaise = 0;
  let freeShippingCoupon = false;
  if (state.couponCode === "WELCOME10" && subtotalPaise >= 50000) {
    couponDiscountPaise = Math.min(Math.round(subtotalPaise * 0.1), 25000);
  } else if (state.couponCode === "FESTIVE150" && subtotalPaise >= 120000) {
    couponDiscountPaise = 15000;
  } else if (state.couponCode === "FREESHIP" && subtotalPaise >= 49900) {
    freeShippingCoupon = true;
  }

  return {
    itemCount,
    mrpTotalPaise,
    subtotalPaise,
    mrpSavingsPaise,
    couponDiscountPaise,
    freeShippingCoupon,
    estimatedTotalPaise: Math.max(0, subtotalPaise - couponDiscountPaise),
    grossWeightG,
  };
}
