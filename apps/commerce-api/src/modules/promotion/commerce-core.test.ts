import { describe, expect, it } from "vitest";
import { CatalogueService } from "../catalogue/catalogue-service.js";
import { InventoryReservationService } from "../inventory/reservation-service.js";
import { PromotionEngine } from "./promotion-engine.js";

describe("Phase 2 Commerce Core — Catalogue, Stock Race (T06) & Promotions (C04–C08)", () => {
  it("prevents category cycles and finds published SKUs via Hindi/Hinglish aliases & typos", () => {
    const cat = new CatalogueService(
      [{ id: "cat_nuts", slug: "nuts", name: "Nuts", parent_id: null, visible: true }],
      [
        {
          id: "p_almonds",
          slug: "iranian-mamra-almonds",
          name: "Iranian Mamra Almonds",
          category_id: "cat_nuts",
          status: "published",
          aliases: ["badam", "mamra"],
          description: "Graded Mamra almonds",
          food_profile: {
            ingredients: "100% Almonds",
            allergens: "Tree Nuts",
            storage: "Cool dry place",
            shelf_life: "6 months",
            origin: "Iran",
            grade: "Select",
            fssai_verified_date: "2026-11-15",
          },
          variants: [
            {
              id: "v_alm_500",
              sku: "DFF-MAMRA-500G",
              barcode: "8901234567890",
              label: "500 g",
              net_weight_g: 500,
              gross_weight_g: 560,
              mrp_paise: 185000,
              price_paise: 162500,
              hsn_code: "08021200",
              gst_rate_bps: 500,
              archived: false,
            },
          ],
        },
        {
          id: "p_draft",
          slug: "unpublished-pack",
          name: "Draft Badam Pack",
          category_id: "cat_nuts",
          status: "draft",
          aliases: ["badam"],
          description: "Should never appear in public search",
          food_profile: {
            ingredients: "Almonds",
            allergens: "Tree Nuts",
            storage: "Dry",
            shelf_life: "6m",
            origin: "Iran",
            grade: "A",
            fssai_verified_date: "2026-11-15",
          },
          variants: [],
        },
      ],
    );

    expect(() =>
      cat.upsertCategory({ id: "cat_nuts", slug: "nuts", name: "Nuts", parent_id: "cat_nuts", visible: true }),
    ).toThrow("CATEGORY_CYCLE_DETECTED");

    // Alias match excludes draft item
    expect(cat.searchPublished("badam").map((p) => p.id)).toEqual(["p_almonds"]);
    // Typo tolerance ("badaam")
    expect(cat.searchPublished("badaam").map((p) => p.id)).toEqual(["p_almonds"]);
    // Exact SKU match
    expect(cat.searchPublished("DFF-MAMRA-500G").map((p) => p.id)).toEqual(["p_almonds"]);
  });

  it("prevents two concurrent shoppers from reserving the last remaining stock unit (T06)", () => {
    const inv = new InventoryReservationService();
    inv.setStock("v_alm_500", "loc_jaipur_hq", 1);

    const r1 = inv.reserve({
      variant_id: "v_alm_500",
      location_id: "loc_jaipur_hq",
      quantity: 1,
      reference_id: "attempt_shopper_1",
      ttl_ms: 60_000,
      now_ms: 1_000,
    });
    const r2 = inv.reserve({
      variant_id: "v_alm_500",
      location_id: "loc_jaipur_hq",
      quantity: 1,
      reference_id: "attempt_shopper_2",
      ttl_ms: 60_000,
      now_ms: 1_005,
    });

    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(false);
    expect(inv.getAvailableToPromise("v_alm_500", "loc_jaipur_hq", 1_010)).toBe(0);

    // After TTL expiry, unit automatically becomes available again
    expect(inv.getAvailableToPromise("v_alm_500", "loc_jaipur_hq", 62_000)).toBe(1);
  });

  it("enforces private offer isolation (C05), concurrent final-use cap (C07), and emergency pause (C12)", () => {
    const promo = new PromotionEngine();
    promo.upsertRule({
      id: "promo_vip",
      code: "VIP200",
      type: "fixed",
      value: 20000,
      min_spend_paise: 50000,
      max_discount_paise: 20000,
      visibility: "private",
      allowed_customer_ids: ["cust_1"],
      stacking_group: "cart_discount",
      priority: 1,
      status: "active",
      starts_at: "2026-01-01T00:00:00Z",
      ends_at: "2027-01-01T00:00:00Z",
      max_total_uses: 1,
      max_uses_per_customer: 1,
      creative: { mode: "text-only", headline: "VIP ₹200 off", terms: "Invite only" },
      version: 1,
    });

    // Private offer never leaked in public offer list (C05)
    expect(promo.listPublicActiveOffers(new Date("2026-12-15T00:00:00Z"))).toHaveLength(0);

    // Unauthorized customer rejected
    const denied = promo.evaluate({
      code: "VIP200",
      customer_id: "cust_2",
      lines: [{ line_id: "l1", eligible_subtotal_paise: 80000 }],
      now: new Date("2026-12-15T00:00:00Z"),
    });
    expect(denied.ok).toBe(false);

    // Final-use race: only 1 reservation succeeds (C07)
    expect(promo.reserveUsage("VIP200", "cust_1")).toBe(true);
    expect(promo.reserveUsage("VIP200", "cust_1")).toBe(false);

    // Emergency pause immediately stops redemptions (C12)
    promo.releaseUsage("VIP200", "cust_1");
    expect(promo.pauseRule("VIP200")).toBe(true);
    expect(promo.reserveUsage("VIP200", "cust_1")).toBe(false);
  });
});
