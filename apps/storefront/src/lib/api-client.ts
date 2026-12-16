import { getApiBaseUrl } from "./collections";
import { SYNTHETIC_PRODUCTS, type StorefrontProduct } from "./catalogue";

/**
 * Typed Storefront API Client (V1.3 Sections 04, 05, 13, 17, 26).
 * Connects all storefront screens to live @dff/commerce-api (/v1/*) with
 * bounded timeouts and graceful fallback to local fixtures when offline.
 */

export interface ApiProductRecord {
  id: string;
  slug: string;
  name: string;
  category_id: string;
  status: "draft" | "published" | "archived";
  aliases: string[];
  description: string;
  food_profile: {
    ingredients: string;
    allergens: string;
    storage: string;
    shelf_life: string;
    origin: string;
    grade: string;
    fssai_verified_date: string;
    manufacturer_packer?: string;
    nutrition_per_100g?: {
      energy_kcal: number;
      protein_g: number;
      carbs_g: number;
      fat_g: number;
      fiber_g: number;
    };
  };
  variants: Array<{
    id: string;
    sku: string;
    label: string;
    net_weight_g: number;
    gross_weight_g: number;
    mrp_paise: number;
    price_paise: number;
    hsn_code: string;
    gst_rate_bps: number;
    available_qty?: number;
  }>;
}

export interface PublicPromotionOffer {
  id: string;
  code: string;
  type: string;
  min_spend_paise: number;
  max_discount_paise: number | null;
  creative: {
    mode: "with-image" | "text-only";
    headline: string;
    terms: string;
    alt_text?: string;
    focal_point_x?: number;
    focal_point_y?: number;
    bg_hex?: string;
    text_hex?: string;
  };
}

export interface ProductReviewDto {
  id: string;
  product_slug: string;
  verified_order_id: string;
  customer_display_name: string;
  rating: number;
  title: string;
  comment: string;
  created_at: string;
}

export interface JournalArticleDto {
  id: string;
  slug: string;
  title: string;
  author: string;
  reviewed_at: string;
  summary: string;
  body_markdown: string;
  related_product_slugs: string[];
  faqs: Array<{ question: string; answer: string }>;
}

const CATEGORY_ID_LABELS: Record<string, string> = {
  cat_almonds: "Almonds",
  cat_cashews: "Cashews",
  cat_walnuts: "Walnuts",
  cat_dates: "Dates & Figs",
};

const CATEGORY_ACCENTS: Record<string, string> = {
  Almonds: "#F3EDE1",
  Cashews: "#F6F1E6",
  Walnuts: "#EFEAE0",
  "Dates & Figs": "#F2ECE4",
};

export function mapApiProductToStorefront(record: ApiProductRecord): StorefrontProduct {
  const fallbackMatch = SYNTHETIC_PRODUCTS.find((p) => p.slug === record.slug);
  const categoryName =
    CATEGORY_ID_LABELS[record.category_id] ??
    fallbackMatch?.category ??
    record.category_id
      .replace(/^cat_/, "")
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());

  const nut = record.food_profile.nutrition_per_100g;

  return {
    id: record.id,
    slug: record.slug,
    name: record.name,
    hindiAliases: record.aliases,
    category: categoryName,
    shortDescription: record.description,
    accentBg: fallbackMatch?.accentBg ?? CATEGORY_ACCENTS[categoryName] ?? "#F3EDE1",
    disclosure: {
      ingredients: record.food_profile.ingredients,
      allergens: record.food_profile.allergens,
      storage: record.food_profile.storage,
      shelfLife: record.food_profile.shelf_life,
      origin: record.food_profile.origin,
      grade: record.food_profile.grade,
      fssaiVerifiedDate: record.food_profile.fssai_verified_date,
      nutritionPer100g: nut
        ? {
            energyKcal: nut.energy_kcal,
            proteinG: nut.protein_g,
            carbsG: nut.carbs_g,
            fatG: nut.fat_g,
            fiberG: nut.fiber_g,
          }
        : fallbackMatch?.disclosure.nutritionPer100g ?? {
            energyKcal: 580,
            proteinG: 18.0,
            carbsG: 22.0,
            fatG: 48.0,
            fiberG: 7.5,
          },
    },
    variants: record.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      label: v.label,
      netWeightG: v.net_weight_g,
      grossWeightG: v.gross_weight_g,
      mrpPaise: v.mrp_paise,
      pricePaise: v.price_paise,
      availableQty: v.available_qty ?? 20,
      hsnCode: v.hsn_code,
      gstRateBps: v.gst_rate_bps,
    })),
  };
}

async function fetchJsonWithTimeout<T>(path: string, init?: RequestInit, timeoutMs = 2200): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${getApiBaseUrl()}${path}`, {
      ...init,
      signal: controller.signal,
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { message?: string; code?: string };
      throw new Error(errBody.message ?? errBody.code ?? `HTTP_${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchStorefrontCatalogue(query?: string): Promise<StorefrontProduct[]> {
  try {
    const endpoint =
      query && query.trim()
        ? `/v1/search?q=${encodeURIComponent(query.trim())}`
        : "/v1/products";
    const data = await fetchJsonWithTimeout<{ products: ApiProductRecord[] }>(endpoint);
    if (Array.isArray(data.products) && data.products.length > 0) {
      return data.products.map(mapApiProductToStorefront);
    }
  } catch {
    // Graceful degraded fallback when API is offline locally
  }
  if (!query || !query.trim()) return SYNTHETIC_PRODUCTS;
  const q = query.trim().toLowerCase();
  return SYNTHETIC_PRODUCTS.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.hindiAliases.some((a) => a.toLowerCase().includes(q)) ||
      p.variants.some((v) => v.sku.toLowerCase().includes(q)),
  );
}

export async function fetchStorefrontProductBySlug(
  slug: string,
): Promise<StorefrontProduct | undefined> {
  try {
    const data = await fetchJsonWithTimeout<{ product: ApiProductRecord }>(
      `/v1/products/${encodeURIComponent(slug)}`,
    );
    if (data.product) {
      return mapApiProductToStorefront(data.product);
    }
  } catch {
    // Fallback to synthetic catalogue
  }
  return SYNTHETIC_PRODUCTS.find((p) => p.slug === slug);
}

export async function fetchPublicOffers(placement?: string): Promise<PublicPromotionOffer[] | null> {
  try {
    const qs = placement ? `?placement=${encodeURIComponent(placement)}` : "";
    const data = await fetchJsonWithTimeout<{ offers: PublicPromotionOffer[] }>(
      `/v1/promotions/public${qs}`,
    );
    return data.offers;
  } catch {
    return null;
  }
}

export async function fetchPublishedCmsHome(): Promise<{
  announcement?: string;
  eyebrow?: string;
  headline?: string;
  subheadline?: string;
} | null> {
  try {
    const data = await fetchJsonWithTimeout<{
      page: { blocks: Array<{ type: string; props: Record<string, unknown> }> };
    }>("/v1/cms/pages/home");
    const ann = data.page.blocks.find((b) => b.type === "announcement");
    const hero = data.page.blocks.find((b) => b.type === "hero");
    return {
      announcement: typeof ann?.props.text === "string" ? ann.props.text : undefined,
      eyebrow: typeof hero?.props.eyebrow === "string" ? hero.props.eyebrow : undefined,
      headline: typeof hero?.props.headline === "string" ? hero.props.headline : undefined,
      subheadline: typeof hero?.props.subheadline === "string" ? hero.props.subheadline : undefined,
    };
  } catch {
    return null;
  }
}

export async function fetchProductReviews(slug: string): Promise<{
  moderation_policy: string;
  reviews: ProductReviewDto[];
}> {
  try {
    return await fetchJsonWithTimeout<{ moderation_policy: string; reviews: ProductReviewDto[] }>(
      `/v1/products/${encodeURIComponent(slug)}/reviews`,
    );
  } catch {
    return {
      moderation_policy:
        "Purchase-linked reviews only. Unverified orders and fabricated counts are strictly rejected.",
      reviews: [],
    };
  }
}

export async function submitPurchaseReview(
  slug: string,
  payload: {
    verified_order_id: string;
    customer_display_name: string;
    rating: number;
    title: string;
    comment: string;
  },
): Promise<ProductReviewDto> {
  const res = await fetchJsonWithTimeout<{ review: ProductReviewDto }>(
    `/v1/products/${encodeURIComponent(slug)}/reviews`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  return res.review;
}

export async function fetchJournalArticles(): Promise<JournalArticleDto[] | null> {
  try {
    const data = await fetchJsonWithTimeout<{ articles: JournalArticleDto[] }>("/v1/journal");
    return data.articles;
  } catch {
    return null;
  }
}

export async function postCorporateGiftingLead(payload: {
  company_name: string;
  contact_email: string;
  contact_phone?: string;
  estimated_boxes: number;
  occasion?: string;
  notes?: string;
}): Promise<{ lead_id: string }> {
  const data = await fetchJsonWithTimeout<{ lead: { lead_id: string } }>(
    "/v1/gifting/corporate-leads",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  return data.lead;
}

export function trackCouponCopy(code: string): void {
  void fetch(`${getApiBaseUrl()}/v1/promotions/${encodeURIComponent(code)}/copy`, {
    method: "POST",
  }).catch(() => undefined);
}
