import { describe, expect, it } from "vitest";
import { computePer100gPaise, findProductBySlug, searchCatalogue } from "./catalogue";

describe("Storefront Catalogue Search & Per-100g Transparency", () => {
  it("matches English, Hindi, Hinglish aliases and exact SKU codes", () => {
    expect(searchCatalogue("badam").map((p) => p.id)).toEqual(["prod_mamra_almonds"]);
    expect(searchCatalogue("काजू").map((p) => p.id)).toEqual(["prod_cashew_w180"]);
    expect(searchCatalogue("akhrot").map((p) => p.id)).toEqual(["prod_kashmiri_walnuts"]);
    expect(searchCatalogue("DFF-MDJ-500G").map((p) => p.id)).toEqual(["prod_medjool_dates"]);
  });

  it("computes accurate per-100g unit prices in integer paise and finds product by slug", () => {
    expect(computePer100gPaise(84900, 250)).toBe(33960);
    expect(computePer100gPaise(162500, 500)).toBe(32500);
    expect(findProductBySlug("iranian-mamra-almonds")?.name).toBe("Iranian Mamra Almonds");
  });
});
