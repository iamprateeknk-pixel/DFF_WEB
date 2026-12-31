/**
 * Synthetic Phase 1 V3 Catalogue Fixture (no production claims or fabricated reviews).
 * All prices are integer paise; net weight and gross shipping weight are strictly distinct.
 */
export interface ProductVariant {
  id: string;
  sku: string;
  label: string;
  netWeightG: number;
  grossWeightG: number;
  mrpPaise: number;
  pricePaise: number;
  availableQty: number;
  hsnCode: string;
  gstRateBps: number;
}

export interface FoodDisclosure {
  ingredients: string;
  allergens: string;
  storage: string;
  shelfLife: string;
  origin: string;
  grade: string;
  fssaiVerifiedDate: string;
  nutritionPer100g: {
    energyKcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fiberG: number;
  };
}

export interface StorefrontProduct {
  id: string;
  slug: string;
  name: string;
  hindiAliases: string[];
  category: string;
  shortDescription: string;
  accentBg: string;
  imageUrl?: string;
  disclosure: FoodDisclosure;
  variants: ProductVariant[];
}

export const SYNTHETIC_PRODUCTS: StorefrontProduct[] = [
  {
    id: "prod_mamra_almonds",
    slug: "iranian-mamra-almonds",
    name: "Iranian Mamra Almonds",
    hindiAliases: ["badam", "mamra badam", "बादाम"],
    category: "Almonds",
    shortDescription: "Naturally oil-rich, unbleached Mamra kernels graded by size and packed fresh.",
    accentBg: "#F3EDE1",
    disclosure: {
      ingredients: "100% Whole Mamra Almond Kernels (No added oil, salt, or preservatives).",
      allergens: "Contains Tree Nuts (Almonds). Packed in a facility that handles cashews, pistachios, and walnuts.",
      storage: "Store in a cool, dry, airtight container away from direct sunlight. Refrigerate in humid weather.",
      shelfLife: "6 months from date of packaging",
      origin: "Iran (Graded & Packed in Jaipur, Rajasthan)",
      grade: "Select Bold Mamra",
      fssaiVerifiedDate: "2026-11-15",
      nutritionPer100g: { energyKcal: 608, proteinG: 21.4, carbsG: 19.8, fatG: 52.6, fiberG: 12.2 },
    },
    variants: [
      {
        id: "var_mamra_250",
        sku: "DFF-MAMRA-250G",
        label: "250 g",
        netWeightG: 250,
        grossWeightG: 295,
        mrpPaise: 95000,
        pricePaise: 84900,
        availableQty: 42,
        hsnCode: "08021200",
        gstRateBps: 500,
      },
      {
        id: "var_mamra_500",
        sku: "DFF-MAMRA-500G",
        label: "500 g",
        netWeightG: 500,
        grossWeightG: 560,
        mrpPaise: 185000,
        pricePaise: 162500,
        availableQty: 18,
        hsnCode: "08021200",
        gstRateBps: 500,
      },
      {
        id: "var_mamra_1000",
        sku: "DFF-MAMRA-1KG",
        label: "1 kg",
        netWeightG: 1000,
        grossWeightG: 1100,
        mrpPaise: 360000,
        pricePaise: 314900,
        availableQty: 0, // Out-of-stock state demo
        hsnCode: "08021200",
        gstRateBps: 500,
      },
    ],
  },
  {
    id: "prod_cashew_w180",
    slug: "goan-jumbo-cashews-w180",
    name: "Jumbo Whole Cashews (W180)",
    hindiAliases: ["kaju", "काजू", "cashew"],
    category: "Cashews",
    shortDescription: "King-size W180 whole ivory cashews with natural creamy crunch.",
    accentBg: "#F6F1E6",
    disclosure: {
      ingredients: "100% Whole Cashew Kernels (Grade W180).",
      allergens: "Contains Tree Nuts (Cashews).",
      storage: "Keep sealed in a cool, dry place.",
      shelfLife: "6 months from date of packaging",
      origin: "Goa / Konkan, India",
      grade: "W180 King Whole",
      fssaiVerifiedDate: "2026-11-15",
      nutritionPer100g: { energyKcal: 553, proteinG: 18.2, carbsG: 30.2, fatG: 43.8, fiberG: 3.3 },
    },
    variants: [
      {
        id: "var_kaju_250",
        sku: "DFF-W180-250G",
        label: "250 g",
        netWeightG: 250,
        grossWeightG: 290,
        mrpPaise: 46000,
        pricePaise: 39900,
        availableQty: 64,
        hsnCode: "08013220",
        gstRateBps: 500,
      },
      {
        id: "var_kaju_500",
        sku: "DFF-W180-500G",
        label: "500 g",
        netWeightG: 500,
        grossWeightG: 555,
        mrpPaise: 89000,
        pricePaise: 76900,
        availableQty: 31,
        hsnCode: "08013220",
        gstRateBps: 500,
      },
      {
        id: "var_kaju_1000",
        sku: "DFF-W180-1KG",
        label: "1 kg",
        netWeightG: 1000,
        grossWeightG: 1090,
        mrpPaise: 174000,
        pricePaise: 149900,
        availableQty: 9,
        hsnCode: "08013220",
        gstRateBps: 500,
      },
    ],
  },
  {
    id: "prod_kashmiri_walnuts",
    slug: "kashmiri-snow-white-walnut-kernels",
    name: "Kashmiri Snow-White Walnut Halves",
    hindiAliases: ["akhrot", "अखरोट", "walnut"],
    category: "Walnuts",
    shortDescription: "Light-amber, non-bitter Kashmiri walnut halves rich in plant Omega-3.",
    accentBg: "#EFEAE0",
    disclosure: {
      ingredients: "100% Kashmiri Walnut Kernels (Halves).",
      allergens: "Contains Tree Nuts (Walnuts).",
      storage: "Refrigerate after opening to preserve natural oils and prevent bitterness.",
      shelfLife: "5 months from date of packaging",
      origin: "Pulwama, Jammu & Kashmir",
      grade: "Snow-White Extra Light Halves",
      fssaiVerifiedDate: "2026-11-15",
      nutritionPer100g: { energyKcal: 654, proteinG: 15.2, carbsG: 13.7, fatG: 65.2, fiberG: 6.7 },
    },
    variants: [
      {
        id: "var_walnut_250",
        sku: "DFF-WAL-250G",
        label: "250 g",
        netWeightG: 250,
        grossWeightG: 295,
        mrpPaise: 54000,
        pricePaise: 46500,
        availableQty: 27,
        hsnCode: "08023200",
        gstRateBps: 500,
      },
      {
        id: "var_walnut_500",
        sku: "DFF-WAL-500G",
        label: "500 g",
        netWeightG: 500,
        grossWeightG: 560,
        mrpPaise: 104000,
        pricePaise: 89900,
        availableQty: 14,
        hsnCode: "08023200",
        gstRateBps: 500,
      },
    ],
  },
  {
    id: "prod_medjool_dates",
    slug: "jumbo-medjool-dates",
    name: "Jumbo Medjool Dates",
    hindiAliases: ["khajoor", "खजूर", "dates"],
    category: "Dates & Figs",
    shortDescription: "Soft, caramel-like whole Medjool dates with zero added sugar or glucose glaze.",
    accentBg: "#F2ECE4",
    disclosure: {
      ingredients: "100% Natural Whole Medjool Dates with seed (No added sugar or syrup).",
      allergens: "Packed in a facility handling tree nuts.",
      storage: "Keep refrigerated for optimal texture and freshness.",
      shelfLife: "6 months from date of packaging",
      origin: "Jordan",
      grade: "Large / Jumbo",
      fssaiVerifiedDate: "2026-11-15",
      nutritionPer100g: { energyKcal: 277, proteinG: 1.8, carbsG: 75.0, fatG: 0.2, fiberG: 6.7 },
    },
    variants: [
      {
        id: "var_medjool_500",
        sku: "DFF-MDJ-500G",
        label: "500 g",
        netWeightG: 500,
        grossWeightG: 580,
        mrpPaise: 82000,
        pricePaise: 72500,
        availableQty: 22,
        hsnCode: "08041020",
        gstRateBps: 500,
      },
      {
        id: "var_medjool_1000",
        sku: "DFF-MDJ-1KG",
        label: "1 kg",
        netWeightG: 1000,
        grossWeightG: 1120,
        mrpPaise: 158000,
        pricePaise: 139900,
        availableQty: 11,
        hsnCode: "08041020",
        gstRateBps: 500,
      },
    ],
  },
];

export function computePer100gPaise(pricePaise: number, netWeightG: number): number {
  return Math.round((pricePaise * 100) / netWeightG);
}

export function findProductBySlug(slug: string): StorefrontProduct | undefined {
  return SYNTHETIC_PRODUCTS.find((p) => p.slug === slug);
}

export function searchCatalogue(query: string): StorefrontProduct[] {
  const q = query.trim().toLowerCase();
  if (!q) return SYNTHETIC_PRODUCTS;
  return SYNTHETIC_PRODUCTS.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.hindiAliases.some((a) => a.toLowerCase().includes(q)) ||
      p.variants.some((v) => v.sku.toLowerCase().includes(q)),
  );
}
