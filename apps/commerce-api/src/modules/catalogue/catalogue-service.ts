/**
 * Phase 2 — Catalogue, Nested Categories (Acyclic), & Weighted Search Engine (V1.3 Section 05)
 * Supports exact SKU match, English/Hindi/Hinglish aliases, typo tolerance (Levenshtein <= 2),
 * and excludes unpublished/archived products from public search.
 */

export interface CategoryRecord {
  id: string;
  slug: string;
  name: string;
  parent_id: string | null;
  visible: boolean;
}

export interface ProductVariantRecord {
  id: string;
  sku: string;
  barcode: string | null;
  label: string;
  net_weight_g: number;
  gross_weight_g: number;
  mrp_paise: number;
  price_paise: number;
  hsn_code: string;
  gst_rate_bps: number;
  archived: boolean;
}

export interface FoodProfileRecord {
  ingredients: string;
  allergens: string;
  storage: string;
  shelf_life: string;
  origin: string;
  grade: string;
  fssai_verified_date: string;
}

export interface ProductRecord {
  id: string;
  slug: string;
  name: string;
  category_id: string;
  status: "draft" | "published" | "archived";
  aliases: string[];
  description: string;
  food_profile: FoodProfileRecord;
  variants: ProductVariantRecord[];
}

export class CatalogueService {
  private categories = new Map<string, CategoryRecord>();
  private products = new Map<string, ProductRecord>();

  constructor(seedCategories: CategoryRecord[] = [], seedProducts: ProductRecord[] = []) {
    for (const c of seedCategories) this.categories.set(c.id, { ...c });
    for (const p of seedProducts) this.products.set(p.id, structuredClone(p));
  }

  /** Prevents category parent cycles (V1.3 Section 05 invariant). */
  upsertCategory(category: CategoryRecord): CategoryRecord {
    if (category.parent_id === category.id) {
      throw new Error("CATEGORY_CYCLE_DETECTED");
    }

    let cursor = category.parent_id;
    const visited = new Set<string>([category.id]);
    while (cursor) {
      if (visited.has(cursor)) {
        throw new Error("CATEGORY_CYCLE_DETECTED");
      }
      visited.add(cursor);
      cursor = this.categories.get(cursor)?.parent_id ?? null;
    }

    this.categories.set(category.id, { ...category });
    return { ...category };
  }

  /** Enforces SKU uniqueness and distinct net/gross weights. */
  upsertProduct(product: ProductRecord): ProductRecord {
    for (const variant of product.variants) {
      if (variant.net_weight_g <= 0 || variant.gross_weight_g < variant.net_weight_g) {
        throw new Error("INVALID_VARIANT_WEIGHT");
      }
      if (variant.price_paise < 0 || variant.mrp_paise < variant.price_paise) {
        throw new Error("INVALID_VARIANT_PRICE");
      }
      for (const existing of this.products.values()) {
        if (existing.id === product.id) continue;
        if (existing.variants.some((v) => v.sku.toLowerCase() === variant.sku.toLowerCase())) {
          throw new Error(`DUPLICATE_SKU:${variant.sku}`);
        }
      }
    }

    const copy = structuredClone(product);
    this.products.set(copy.id, copy);
    return structuredClone(copy);
  }

  archiveProduct(productId: string): boolean {
    const existing = this.products.get(productId);
    if (!existing) return false;
    existing.status = "archived";
    return true;
  }

  listPublishedProducts(categorySlug?: string): ProductRecord[] {
    let categoryIdFilter: string | null = null;
    if (categorySlug) {
      const cat = [...this.categories.values()].find((c) => c.slug === categorySlug);
      if (!cat) return [];
      categoryIdFilter = cat.id;
    }

    return [...this.products.values()]
      .filter((p) => p.status === "published")
      .filter((p) => !categoryIdFilter || p.category_id === categoryIdFilter)
      .map((p) => ({
        ...structuredClone(p),
        variants: p.variants.filter((v) => !v.archived),
      }));
  }

  getVariantById(variantId: string): { product: ProductRecord; variant: ProductVariantRecord } | null {
    for (const product of this.products.values()) {
      const variant = product.variants.find((v) => v.id === variantId);
      if (variant) {
        return { product: structuredClone(product), variant: structuredClone(variant) };
      }
    }
    return null;
  }

  /**
   * Weighted search with exact SKU boost, Hindi/English/Hinglish aliases, and typo tolerance.
   * Unpublished and archived items are strictly excluded.
   */
  searchPublished(rawQuery: string): ProductRecord[] {
    const query = rawQuery.trim().toLowerCase();
    if (!query) return this.listPublishedProducts();

    const scored: Array<{ product: ProductRecord; score: number }> = [];

    for (const product of this.products.values()) {
      if (product.status !== "published") continue;
      let score = 0;

      // Exact SKU match gets highest weight
      if (product.variants.some((v) => !v.archived && v.sku.toLowerCase() === query)) {
        score += 100;
      }

      if (product.name.toLowerCase().includes(query)) {
        score += 50;
      }

      for (const alias of product.aliases) {
        const a = alias.toLowerCase();
        if (a === query) score += 60;
        else if (a.includes(query) || query.includes(a)) score += 35;
        else if (query.length >= 4 && levenshtein(a, query) <= 2) score += 20;
      }

      // Word-level typo tolerance on product name
      const words = product.name.toLowerCase().split(/\s+/);
      for (const word of words) {
        if (query.length >= 4 && levenshtein(word, query) <= 2) {
          score += 15;
        }
      }

      if (score > 0) {
        scored.push({ product: structuredClone(product), score });
      }
    }

    scored.sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name));
    return scored.map((s) => s.product);
  }
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i]![0] = i;
  for (let j = 0; j <= n; j++) dp[0]![j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i]![j] = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + cost,
      );
    }
  }
  return dp[m]![n]!;
}
