/**
 * Phase 7 — Constrained Gifting Hamper Builder & Corporate Quote Validator (V1.3 Section 14)
 */

export interface HamperBoxSpec {
  box_id: string;
  name: string;
  max_slots: number;
  eligible_skus: string[];
  box_price_paise: number;
}

export interface HamperSelection {
  box_id: string;
  selected_skus: string[];
  gift_message?: string;
}

export function validateHamperSelection(
  box: HamperBoxSpec,
  selection: HamperSelection,
): { ok: true } | { ok: false; code: "EXCEEDS_BOX_CAPACITY" | "INELIGIBLE_SKU" | "EMPTY_HAMPER" } {
  if (selection.selected_skus.length === 0) {
    return { ok: false, code: "EMPTY_HAMPER" };
  }
  if (selection.selected_skus.length > box.max_slots) {
    return { ok: false, code: "EXCEEDS_BOX_CAPACITY" };
  }
  for (const sku of selection.selected_skus) {
    if (!box.eligible_skus.includes(sku)) {
      return { ok: false, code: "INELIGIBLE_SKU" };
    }
  }
  return { ok: true };
}
