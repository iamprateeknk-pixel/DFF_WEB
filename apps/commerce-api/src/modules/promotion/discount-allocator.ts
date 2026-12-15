import { PaiseSchema } from "@dff/validation";

export interface EligibleLineItem {
  line_id: string;
  eligible_subtotal_paise: number;
}

export interface AllocatedLineDiscount {
  line_id: string;
  discount_paise: number;
}

/**
 * Deterministic Integer-Paise Promotion Allocator (V1.3 Section 27).
 * Allocates a cart-level discount proportionally across eligible lines in integer paise.
 * Guarantees:
 * - Sum of allocated line discounts equals min(requestedDiscount, totalEligible).
 * - No line ever receives a discount greater than its eligible subtotal.
 * - Deterministic remainder distribution for accurate partial refunds (C11).
 */
export function allocateDiscountPaise(
  lines: ReadonlyArray<EligibleLineItem>,
  requestedDiscountPaise: number,
): AllocatedLineDiscount[] {
  const requested = PaiseSchema.parse(requestedDiscountPaise);
  const totalEligible = lines.reduce(
    (sum, l) => sum + PaiseSchema.parse(l.eligible_subtotal_paise),
    0,
  );

  if (totalEligible === 0 || requested === 0) {
    return lines.map((l) => ({ line_id: l.line_id, discount_paise: 0 }));
  }

  const effectiveDiscount = Math.min(requested, totalEligible);

  const allocations = lines.map((l) => {
    const exact = (l.eligible_subtotal_paise * effectiveDiscount) / totalEligible;
    const base = Math.floor(exact);
    return {
      line_id: l.line_id,
      eligible: l.eligible_subtotal_paise,
      discount_paise: base,
      remainder: exact - base,
    };
  });

  let remaining =
    effectiveDiscount - allocations.reduce((sum, a) => sum + a.discount_paise, 0);

  // Distribute remaining paise deterministically by largest fractional remainder, then line_id
  const byRemainder = [...allocations].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    return a.line_id.localeCompare(b.line_id);
  });

  for (const item of byRemainder) {
    if (remaining <= 0) break;
    if (item.discount_paise < item.eligible) {
      item.discount_paise += 1;
      remaining -= 1;
    }
  }

  return allocations.map(({ line_id, discount_paise }) => ({ line_id, discount_paise }));
}
