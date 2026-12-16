import { randomUUID } from "node:crypto";

/**
 * Phase 2 — Catalogue, Nested Categories (Acyclic), Weighted Search, SEO Redirects,
 * Purchase-Linked Reviews & Merchant Feed Engine (V1.3 Sections 02, 04, 05, 17)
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
  available_qty?: number;
}

export interface NutritionPer100g {
  energy_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
}

export interface FoodProfileRecord {
  ingredients: string;
  allergens: string;
  storage: string;
  shelf_life: string;
  origin: string;
  grade: string;
  fssai_verified_date: string;
  manufacturer_packer?: string;
  nutrition_per_100g?: NutritionPer100g;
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

export interface RedirectRuleRecord {
  from_path: string;
  to_path: string;
  status_code: 301 | 302 | 308;
  created_by: string;
  created_at: string;
}

export interface VerifiedProductReview {
  id: string;
  product_slug: string;
  verified_order_id: string;
  customer_display_name: string;
  rating: number;
  title: string;
  comment: string;
  moderation_status: "pending" | "approved" | "rejected";
  created_at: string;
}

export interface MerchantFeedItem {
  id: string;
  item_group_id: string;
  title: string;
  description: string;
  link: string;
  price: string;
  sale_price: string;
  availability: "in_stock" | "out_of_stock";
  net_weight_g: number;
  hsn_code: string;
  brand: "Dry Fruit Farm";
}

export class CatalogueService {
  private categories = new Map<string, CategoryRecord>();
  private products = new Map<string, ProductRecord>();
  private redirects = new Map<string, RedirectRuleRecord>();
  private reviews = new Map<string, VerifiedProductReview>();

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

  listCategories(onlyVisible: boolean = false): CategoryRecord[] {
    return [...this.categories.values()]
      .filter((c) => !onlyVisible || c.visible)
      .map((c) => ({ ...c }));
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

  listAllProducts(): ProductRecord[] {
    return [...this.products.values()].map((p) => structuredClone(p));
  }

  listPublishedProducts(
    categorySlug?: string,
    getAvailableQty?: (variantId: string) => number,
  ): ProductRecord[] {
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
        variants: p.variants
          .filter((v) => !v.archived)
          .map((v) => ({
            ...v,
            ...(getAvailableQty ? { available_qty: getAvailableQty(v.id) } : {}),
          })),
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
  searchPublished(
    rawQuery: string,
    getAvailableQty?: (variantId: string) => number,
  ): ProductRecord[] {
    const query = rawQuery.trim().toLowerCase();
    if (!query) return this.listPublishedProducts(undefined, getAvailableQty);

    const scored: Array<{ product: ProductRecord; score: number }> = [];

    for (const product of this.products.values()) {
      if (product.status !== "published") continue;
      let score = 0;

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

      const words = product.name.toLowerCase().split(/\s+/);
      for (const word of words) {
        if (query.length >= 4 && levenshtein(word, query) <= 2) {
          score += 15;
        }
      }

      if (score > 0) {
        scored.push({
          product: {
            ...structuredClone(product),
            variants: product.variants
              .filter((v) => !v.archived)
              .map((v) => ({
                ...v,
                ...(getAvailableQty ? { available_qty: getAvailableQty(v.id) } : {}),
              })),
          },
          score,
        });
      }
    }

    scored.sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name));
    return scored.map((s) => s.product);
  }

  /** SEO Redirect Registry preventing self/chain cycles (V1.3 Sec 05). */
  upsertRedirect(params: {
    from_path: string;
    to_path: string;
    status_code?: 301 | 302 | 308;
    created_by: string;
  }): RedirectRuleRecord {
    const from = params.from_path.trim();
    const to = params.to_path.trim();
    if (!from.startsWith("/") || !to.startsWith("/") || from === to) {
      throw new Error("INVALID_REDIRECT_PATH");
    }
    let cursor: string | undefined = to;
    const visited = new Set<string>([from]);
    while (cursor) {
      if (visited.has(cursor)) {
        throw new Error("REDIRECT_CYCLE_DETECTED");
      }
      visited.add(cursor);
      cursor = this.redirects.get(cursor)?.to_path;
    }
    const rec: RedirectRuleRecord = {
      from_path: from,
      to_path: to,
      status_code: params.status_code ?? 301,
      created_by: params.created_by,
      created_at: new Date().toISOString(),
    };
    this.redirects.set(from, rec);
    return { ...rec };
  }

  listRedirects(): RedirectRuleRecord[] {
    return [...this.redirects.values()].map((r) => ({ ...r }));
  }

  /**
   * Purchase-Linked Product Reviews (V1.3 Sec 02 & 04):
   * Rejects unverified order IDs and duplicate reviews for the same order+product.
   */
  submitPurchaseLinkedReview(params: {
    product_slug: string;
    verified_order_id: string;
    customer_display_name: string;
    rating: number;
    title: string;
    comment: string;
    isOrderVerified: (orderId: string) => boolean;
  }):
    | { ok: true; review: VerifiedProductReview }
    | {
        ok: false;
        code:
          | "PRODUCT_NOT_FOUND"
          | "ORDER_NOT_VERIFIED"
          | "DUPLICATE_REVIEW"
          | "INVALID_RATING";
      } {
    const product = [...this.products.values()].find(
      (p) => p.slug === params.product_slug && p.status === "published",
    );
    if (!product) return { ok: false, code: "PRODUCT_NOT_FOUND" };
    if (!Number.isInteger(params.rating) || params.rating < 1 || params.rating > 5) {
      return { ok: false, code: "INVALID_RATING" };
    }
    if (!params.verified_order_id || !params.isOrderVerified(params.verified_order_id)) {
      return { ok: false, code: "ORDER_NOT_VERIFIED" };
    }
    const dup = [...this.reviews.values()].some(
      (r) =>
        r.product_slug === params.product_slug &&
        r.verified_order_id === params.verified_order_id,
    );
    if (dup) return { ok: false, code: "DUPLICATE_REVIEW" };

    const review: VerifiedProductReview = {
      id: randomUUID(),
      product_slug: params.product_slug,
      verified_order_id: params.verified_order_id,
      customer_display_name: params.customer_display_name.trim() || "Verified Buyer",
      rating: params.rating,
      title: params.title.trim().slice(0, 120),
      comment: params.comment.trim().slice(0, 1000),
      moderation_status: "approved",
      created_at: new Date().toISOString(),
    };
    this.reviews.set(review.id, review);
    return { ok: true, review: { ...review } };
  }

  listApprovedReviews(productSlug: string): VerifiedProductReview[] {
    return [...this.reviews.values()]
      .filter((r) => r.product_slug === productSlug && r.moderation_status === "approved")
      .map((r) => ({ ...r }));
  }

  /** Structured Merchant Feed for published variants (V1.3 Sec 05). */
  buildMerchantFeed(
    storeBaseUrl: string,
    getAvailableQty?: (variantId: string) => number,
  ): MerchantFeedItem[] {
    const cleanBase = storeBaseUrl.replace(/\/$/, "");
    const items: MerchantFeedItem[] = [];
    for (const product of this.listPublishedProducts(undefined, getAvailableQty)) {
      for (const variant of product.variants) {
        const qty = variant.available_qty ?? 1;
        items.push({
          id: variant.sku,
          item_group_id: product.id,
          title: `${product.name} — ${variant.label}`,
          description: product.description,
          link: `${cleanBase}/products/${product.slug}`,
          price: `${(variant.mrp_paise / 100).toFixed(2)} INR`,
          sale_price: `${(variant.price_paise / 100).toFixed(2)} INR`,
          availability: qty > 0 ? "in_stock" : "out_of_stock",
          net_weight_g: variant.net_weight_g,
          hsn_code: variant.hsn_code,
          brand: "Dry Fruit Farm",
        });
      }
    }
    return items;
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
