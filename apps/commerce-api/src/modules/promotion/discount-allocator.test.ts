import { describe, expect, it } from "vitest";
import { allocateDiscountPaise } from "./discount-allocator.js";

describe("Promotion Discount Allocator (V1.3 Section 27 / C11)", () => {
  it("distributes rounding remainder deterministically so total equals exact discount", () => {
    const result = allocateDiscountPaise(
      [
        { line_id: "line_a", eligible_subtotal_paise: 10000 },
        { line_id: "line_b", eligible_subtotal_paise: 10000 },
        { line_id: "line_c", eligible_subtotal_paise: 10000 },
      ],
      1000, // ₹10.00 split across 3 equal lines -> 334, 333, 333
    );

    expect(result).toEqual([
      { line_id: "line_a", discount_paise: 334 },
      { line_id: "line_b", discount_paise: 333 },
      { line_id: "line_c", discount_paise: 333 },
    ]);
    expect(result.reduce((s, r) => s + r.discount_paise, 0)).toBe(1000);
  });

  it("caps discount at total eligible amount and never exceeds any line subtotal", () => {
    const result = allocateDiscountPaise(
      [
        { line_id: "line_1", eligible_subtotal_paise: 25000 },
        { line_id: "line_2", eligible_subtotal_paise: 15000 },
      ],
      99999,
    );

    expect(result).toEqual([
      { line_id: "line_1", discount_paise: 25000 },
      { line_id: "line_2", discount_paise: 15000 },
    ]);
  });
});
