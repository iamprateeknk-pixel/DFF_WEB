"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageCircle,
  Minus,
  Plus,
  ShieldCheck,
  Star,
  Store,
  Zap,
} from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { formatPaiseToInr } from "@dff/validation";
import { StorefrontShell } from "@/components/StorefrontShell";
import { useCart } from "@/components/CartContext";
import { computePer100gPaise, findProductBySlug, type StorefrontProduct } from "@/lib/catalogue";
import {
  fetchProductReviews,
  fetchStorefrontProductBySlug,
  submitPurchaseReview,
  type ProductReviewDto,
} from "@/lib/api-client";

const GALLERY_SLIDES = [
  {
    id: "front",
    label: "Front Pack",
    caption: "Airtight nitrogen-flushed stand-up pouch with grade & net weight clearly stated.",
  },
  {
    id: "back_label",
    label: "Back Nutrition & FSSAI Label",
    caption: "Complete nutrition per 100g, allergen warning, batch lot number, and FSSAI verification date.",
  },
  {
    id: "closeup",
    label: "Kernel Close-Up",
    caption: "Unbleached natural kernel texture photographed under neutral studio daylight.",
  },
  {
    id: "size_ref",
    label: "Size Reference",
    caption: "Actual graded kernel size comparison — zero AI-generated food imagery.",
  },
];

export default function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);
  const router = useRouter();
  const [product, setProduct] = useState<StorefrontProduct | undefined>(() =>
    findProductBySlug(slug),
  );
  const { getVariantQty, updateQuantity, openDrawer, toggleWishlist, isWishlisted } = useCart();
  const [selectedVariantId, setSelectedVariantId] = useState(product?.variants[0]?.id ?? "");
  const [slideIdx, setSlideIdx] = useState(0);

  const [reviews, setReviews] = useState<ProductReviewDto[]>([]);
  const [moderationPolicy, setModerationPolicy] = useState(
    "Purchase-linked reviews only. Unverified orders and fabricated counts are strictly rejected.",
  );
  const [reviewOrderId, setReviewOrderId] = useState("");
  const [reviewName, setReviewName] = useState("");
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [reviewStatus, setReviewStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void fetchStorefrontProductBySlug(slug).then((found) => {
      if (found) {
        setProduct(found);
        setSelectedVariantId((prev) =>
          found.variants.some((v) => v.id === prev) ? prev : (found.variants[0]?.id ?? ""),
        );
      }
    });
    void fetchProductReviews(slug).then((data) => {
      setModerationPolicy(data.moderation_policy);
      setReviews(data.reviews);
    });
  }, [slug]);

  if (!product) {
    return (
      <StorefrontShell>
        <main style={{ maxWidth: "960px", margin: "40px auto", padding: "20px" }}>
          <h1>Product Not Found</h1>
          <Link href="/" style={{ textDecoration: "underline" }}>
            Return to Storefront
          </Link>
        </main>
      </StorefrontShell>
    );
  }

  const variant =
    product.variants.find((v) => v.id === selectedVariantId) ?? product.variants[0]!;
  const qtyInCart = getVariantQty(variant.id);
  const per100gPaise = computePer100gPaise(variant.pricePaise, variant.netWeightG);
  const isOutOfStock = variant.availableQty <= 0;
  const savedInWishlist = isWishlisted(variant.id);
  const activeSlide = GALLERY_SLIDES[slideIdx] ?? GALLERY_SLIDES[0]!;

  const lineTemplate = {
    productId: product.id,
    productSlug: product.slug,
    productName: product.name,
    variantId: variant.id,
    sku: variant.sku,
    packLabel: variant.label,
    netWeightG: variant.netWeightG,
    grossWeightG: variant.grossWeightG,
    mrpPaise: variant.mrpPaise,
    unitPricePaise: variant.pricePaise,
  };

  // Schema.org Product + Offer Structured Data (V1.3 Section 05 SEO)
  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.shortDescription,
    sku: variant.sku,
    brand: {
      "@type": "Brand",
      name: "Dry Fruit Farm",
    },
    countryOfOrigin: product.disclosure.origin,
    offers: product.variants.map((v) => ({
      "@type": "Offer",
      sku: v.sku,
      name: `${product.name} (${v.label})`,
      priceCurrency: "INR",
      price: (v.pricePaise / 100).toFixed(2),
      availability:
        v.availableQty > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      seller: {
        "@type": "Organization",
        name: "Chirasvi Retail Private Limited",
      },
    })),
    ...(reviews.length > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: (
              reviews.reduce((s, r) => s + r.rating, 0) / reviews.length
            ).toFixed(1),
            reviewCount: reviews.length,
          },
        }
      : {}),
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewStatus(null);
    try {
      const created = await submitPurchaseReview(product.slug, {
        verified_order_id: reviewOrderId.trim(),
        customer_display_name: reviewName.trim() || "Verified Buyer",
        rating: reviewRating,
        title: reviewTitle.trim(),
        comment: reviewComment.trim(),
      });
      setReviews((prev) => [created, ...prev]);
      setReviewStatus({ ok: true, text: "Verified purchase review published." });
      setReviewOrderId("");
      setReviewTitle("");
      setReviewComment("");
    } catch (err) {
      setReviewStatus({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : "Review rejected — a verified DFF order ID is required.",
      });
    }
  };

  return (
    <StorefrontShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd) }}
      />
      <main style={{ maxWidth: "1200px", margin: "0 auto", padding: "24px 20px" }}>
        <Link
          href="/"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            fontSize: "0.875rem",
            color: dffColors.mutedText,
            marginBottom: "20px",
          }}
        >
          <ArrowLeft size={16} /> Back to Shop
        </Link>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
            gap: "28px",
          }}
        >
          {/* Accessible Keyboard-Navigable Multi-Angle Pack Gallery (Annex 01 / V3 Sec 25) */}
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <div
              tabIndex={0}
              role="region"
              aria-label={`${product.name} product gallery`}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") {
                  setSlideIdx((i) => (i + 1) % GALLERY_SLIDES.length);
                } else if (e.key === "ArrowLeft") {
                  setSlideIdx((i) => (i - 1 + GALLERY_SLIDES.length) % GALLERY_SLIDES.length);
                }
              }}
              style={{
                backgroundColor: product.accentBg,
                border: `1px solid ${dffColors.border}`,
                borderRadius: "8px",
                padding: "24px",
                minHeight: "320px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span
                  style={{
                    backgroundColor: dffColors.white,
                    border: `1px solid ${dffColors.border}`,
                    padding: "4px 10px",
                    borderRadius: "4px",
                    fontSize: "0.8125rem",
                    fontWeight: 600,
                  }}
                >
                  {product.category} • {product.disclosure.grade}
                </span>
                <span style={{ fontSize: "0.75rem", fontWeight: 700, color: dffColors.mutedText }}>
                  View {slideIdx + 1} / {GALLERY_SLIDES.length}
                </span>
              </div>

              <div>
                <p style={{ margin: 0, fontWeight: 700, fontSize: "1.125rem" }}>
                  {activeSlide.label} — {variant.label}
                </p>
                <p style={{ margin: "6px 0 0", fontSize: "0.875rem", color: dffColors.mutedText }}>
                  {activeSlide.caption}
                </p>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <button
                  type="button"
                  aria-label="Previous gallery view"
                  onClick={() =>
                    setSlideIdx((i) => (i - 1 + GALLERY_SLIDES.length) % GALLERY_SLIDES.length)
                  }
                  style={{
                    minWidth: "40px",
                    minHeight: "40px",
                    borderRadius: "6px",
                    border: `1px solid ${dffColors.border}`,
                    backgroundColor: dffColors.white,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  type="button"
                  aria-label="Next gallery view"
                  onClick={() => setSlideIdx((i) => (i + 1) % GALLERY_SLIDES.length)}
                  style={{
                    minWidth: "40px",
                    minHeight: "40px",
                    borderRadius: "6px",
                    border: `1px solid ${dffColors.border}`,
                    backgroundColor: dffColors.white,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>

            <div role="tablist" aria-label="Pack views" style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {GALLERY_SLIDES.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === slideIdx}
                  onClick={() => setSlideIdx(idx)}
                  style={{
                    flex: "1 1 110px",
                    minHeight: "38px",
                    padding: "4px 8px",
                    borderRadius: "6px",
                    border:
                      idx === slideIdx
                        ? `1.5px solid ${dffColors.brandNavy}`
                        : `1px solid ${dffColors.border}`,
                    backgroundColor: idx === slideIdx ? dffColors.champagne : dffColors.white,
                    fontSize: "0.75rem",
                    fontWeight: idx === slideIdx ? 700 : 500,
                    cursor: "pointer",
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Purchase Panel (Zero PIN Prompt) */}
          <div
            style={{
              backgroundColor: dffColors.white,
              border: `1px solid ${dffColors.border}`,
              borderRadius: "8px",
              padding: "24px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
              <p style={{ margin: 0, fontSize: "0.8125rem", color: dffColors.mutedText }}>
                Origin: {product.disclosure.origin} • SKU: {variant.sku}
              </p>
              <button
                type="button"
                onClick={() => toggleWishlist(variant.id)}
                aria-pressed={savedInWishlist}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  minHeight: "36px",
                  padding: "4px 10px",
                  borderRadius: "6px",
                  border: `1px solid ${dffColors.border}`,
                  backgroundColor: savedInWishlist ? dffColors.champagne : dffColors.ivory,
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <Heart size={14} fill={savedInWishlist ? dffColors.brandNavy : "none"} />
                {savedInWishlist ? "Saved" : "Save"}
              </button>
            </div>
            <h1 style={{ margin: "0 0 8px", fontSize: "1.625rem" }}>{product.name}</h1>

            {/* Verified Buyer Review & FSSAI Trust Pill */}
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px", marginBottom: "12px", fontSize: "0.75rem" }}>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  padding: "3px 8px",
                  borderRadius: "999px",
                  backgroundColor: "#EEF5EF",
                  color: dffColors.sage,
                  fontWeight: 700,
                }}
              >
                <Star size={12} fill={dffColors.sage} />
                {reviews.length > 0
                  ? `${(reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1)} / 5 (${reviews.length} Verified)`
                  : "Verified DFF Buyers Only"}
              </span>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  padding: "3px 8px",
                  borderRadius: "999px",
                  backgroundColor: dffColors.ivory,
                  border: `1px solid ${dffColors.border}`,
                  color: dffColors.brandNavy,
                  fontWeight: 600,
                }}
              >
                <ShieldCheck size={12} color={dffColors.brandGold} />
                FSSAI Verified • Zero Mineral Oil
              </span>
            </div>

            <p style={{ margin: "0 0 18px", color: dffColors.mutedText }}>
              {product.shortDescription}
            </p>

            <div style={{ marginBottom: "18px" }}>
              <div style={{ fontSize: "0.8125rem", fontWeight: 700, marginBottom: "8px" }}>
                Select Pack Weight (Net {variant.netWeightG}g / Gross {variant.grossWeightG}g)
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {product.variants.map((v) => {
                  const active = v.id === variant.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVariantId(v.id)}
                      style={{
                        minHeight: "44px",
                        padding: "6px 14px",
                        borderRadius: "6px",
                        border: active
                          ? `2px solid ${dffColors.brandNavy}`
                          : `1px solid ${dffColors.border}`,
                        backgroundColor: active ? dffColors.champagne : dffColors.white,
                        fontWeight: active ? 700 : 500,
                        cursor: "pointer",
                      }}
                    >
                      {v.label} — {formatPaiseToInr(v.pricePaise)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "baseline", gap: "12px", marginBottom: "16px", flexWrap: "wrap" }}>
              <span style={{ fontSize: "1.75rem", fontWeight: 700 }}>
                {formatPaiseToInr(variant.pricePaise)}
              </span>
              <span
                style={{
                  fontSize: "1rem",
                  color: dffColors.mutedText,
                  textDecoration: "line-through",
                }}
              >
                {formatPaiseToInr(variant.mrpPaise)}
              </span>
              <span style={{ fontSize: "0.875rem", color: dffColors.sage, fontWeight: 600 }}>
                {formatPaiseToInr(per100gPaise)} / 100g (Incl. GST • {variant.availableQty} in stock)
              </span>
            </div>

            {isOutOfStock ? (
              <button
                type="button"
                disabled
                style={{
                  width: "100%",
                  minHeight: "48px",
                  borderRadius: "6px",
                  border: `1px solid ${dffColors.border}`,
                  backgroundColor: dffColors.ivory,
                  color: dffColors.mutedText,
                  fontWeight: 600,
                }}
              >
                Currently Out of Stock
              </button>
            ) : qtyInCart === 0 ? (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <button
                  type="button"
                  onClick={() => {
                    updateQuantity(lineTemplate, 1);
                    openDrawer();
                  }}
                  style={{
                    minHeight: "48px",
                    borderRadius: "6px",
                    border: `2px solid ${dffColors.brandNavy}`,
                    backgroundColor: dffColors.white,
                    color: dffColors.brandNavy,
                    fontWeight: 700,
                    fontSize: "0.9375rem",
                    cursor: "pointer",
                  }}
                >
                  Add {variant.label} to Cart
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateQuantity(lineTemplate, 1);
                    router.push("/checkout");
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "6px",
                    minHeight: "48px",
                    borderRadius: "6px",
                    border: "none",
                    backgroundColor: dffColors.brandNavy,
                    color: dffColors.white,
                    fontWeight: 700,
                    fontSize: "0.9375rem",
                    cursor: "pointer",
                  }}
                >
                  <Zap size={16} color={dffColors.brandGold} /> Buy Now
                </button>
              </div>
            ) : (
              <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
                <div
                  style={{
                    flex: "1 1 160px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    minHeight: "48px",
                    borderRadius: "6px",
                    border: `2px solid ${dffColors.brandNavy}`,
                    padding: "0 8px",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => updateQuantity(lineTemplate, qtyInCart - 1)}
                    aria-label="Decrease quantity"
                    style={{ minWidth: "40px", minHeight: "40px", border: "none", background: "none", cursor: "pointer" }}
                  >
                    <Minus size={16} />
                  </button>
                  <strong>{qtyInCart} in cart</strong>
                  <button
                    type="button"
                    onClick={() => updateQuantity(lineTemplate, qtyInCart + 1)}
                    aria-label="Increase quantity"
                    style={{ minWidth: "40px", minHeight: "40px", border: "none", background: "none", cursor: "pointer" }}
                  >
                    <Plus size={16} />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => router.push("/checkout")}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    minHeight: "48px",
                    padding: "0 18px",
                    borderRadius: "6px",
                    border: "none",
                    backgroundColor: dffColors.brandNavy,
                    color: dffColors.white,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  <Zap size={16} color={dffColors.brandGold} /> Checkout Now
                </button>
                <button
                  type="button"
                  onClick={openDrawer}
                  style={{
                    minHeight: "48px",
                    padding: "0 14px",
                    borderRadius: "6px",
                    border: `1px solid ${dffColors.border}`,
                    backgroundColor: dffColors.champagne,
                    color: dffColors.brandNavy,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Cart
                </button>
              </div>
            )}

            {/* 1-Line Freshness & 48-Hr Replacement Guarantee right below CTA */}
            <div
              style={{
                marginTop: "14px",
                padding: "10px 12px",
                borderRadius: "6px",
                backgroundColor: "#EEF5EF",
                border: `1px solid ${dffColors.sage}`,
                fontSize: "0.8125rem",
                color: dffColors.deepNavy,
                display: "flex",
                alignItems: "flex-start",
                gap: "8px",
              }}
            >
              <CheckCircle2 size={16} color={dffColors.sage} style={{ flexShrink: 0, marginTop: "2px" }} />
              <span>
                <strong>Freshness Promise:</strong> Damaged seal or quality concern?{" "}
                <strong>48-hour hassle-free replacement</strong> from Chirasvi Retail Pvt. Ltd.,
                Jaipur.
              </span>
            </div>

            {/* Batch, Origin & Zero-Adulteration Proof Strip */}
            <div
              style={{
                marginTop: "12px",
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
                gap: "8px",
                fontSize: "0.75rem",
              }}
            >
              {[
                { title: "Unbleached & Pure", desc: "Zero mineral oil or artificial gloss" },
                { title: "Nitrogen-Flushed", desc: "Airtight pouch locks natural crunch" },
                { title: "Razorpay UPI & COD", desc: "GPay, PhonePe, Paytm, Cards & COD" },
              ].map((item) => (
                <div
                  key={item.title}
                  style={{
                    padding: "8px 10px",
                    borderRadius: "6px",
                    backgroundColor: dffColors.ivory,
                    border: `1px solid ${dffColors.border}`,
                  }}
                >
                  <div style={{ fontWeight: 700, color: dffColors.brandNavy }}>{item.title}</div>
                  <div style={{ color: dffColors.mutedText, marginTop: "2px" }}>{item.desc}</div>
                </div>
              ))}
            </div>

            {/* Real Physical Store + Direct WhatsApp Support Strip */}
            <div
              style={{
                marginTop: "12px",
                paddingTop: "12px",
                borderTop: `1px solid ${dffColors.border}`,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                fontSize: "0.75rem",
                color: dffColors.mutedText,
              }}
            >
              <Link
                href="/stores"
                style={{ display: "inline-flex", alignItems: "center", gap: "5px", color: dffColors.brandNavy, fontWeight: 600 }}
              >
                <Store size={14} color={dffColors.brandGold} />
                6 Physical Stores in Jaipur &amp; Jodhpur
              </Link>
              <Link
                href="/account"
                style={{ display: "inline-flex", alignItems: "center", gap: "5px", color: dffColors.sage, fontWeight: 600 }}
              >
                <MessageCircle size={14} />
                Need help? Jaipur Support Desk
              </Link>
            </div>

            <p style={{ margin: "10px 0 0", fontSize: "0.75rem", color: dffColors.mutedText }}>
              Delivery serviceability, ETA, and exact shipping fees are checked automatically at
              checkout — no PIN entry needed here.
            </p>
          </div>
        </div>

        {/* Transparent Food & Nutrition Disclosures */}
        <section
          style={{
            marginTop: "28px",
            backgroundColor: dffColors.white,
            border: `1px solid ${dffColors.border}`,
            borderRadius: "8px",
            padding: "24px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
            <ShieldCheck size={20} color={dffColors.sage} />
            <h2 style={{ margin: 0, fontSize: "1.25rem" }}>
              Verified Food &amp; Label Disclosures
            </h2>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: "16px",
              fontSize: "0.875rem",
            }}
          >
            <div>
              <strong>Ingredients</strong>
              <p style={{ color: dffColors.mutedText, margin: "4px 0 12px" }}>
                {product.disclosure.ingredients}
              </p>
              <strong>Allergens</strong>
              <p style={{ color: dffColors.mutedText, margin: "4px 0 0" }}>
                {product.disclosure.allergens}
              </p>
            </div>
            <div>
              <strong>Storage &amp; Shelf Life</strong>
              <p style={{ color: dffColors.mutedText, margin: "4px 0 12px" }}>
                {product.disclosure.storage} ({product.disclosure.shelfLife})
              </p>
              <strong>HSN / GST &amp; Verification</strong>
              <p style={{ color: dffColors.mutedText, margin: "4px 0 0" }}>
                HSN {variant.hsnCode} ({variant.gstRateBps / 100}% GST) • Verified{" "}
                {product.disclosure.fssaiVerifiedDate}
              </p>
            </div>
            <div>
              <strong>Nutrition per 100g (Approx.)</strong>
              <ul style={{ margin: "6px 0 0", paddingLeft: "18px", color: dffColors.mutedText }}>
                <li>Energy: {product.disclosure.nutritionPer100g.energyKcal} kcal</li>
                <li>Protein: {product.disclosure.nutritionPer100g.proteinG} g</li>
                <li>Carbohydrates: {product.disclosure.nutritionPer100g.carbsG} g</li>
                <li>Total Fat: {product.disclosure.nutritionPer100g.fatG} g</li>
                <li>Dietary Fiber: {product.disclosure.nutritionPer100g.fiberG} g</li>
              </ul>
            </div>
          </div>
        </section>

        {/* Purchase-Linked Verified Reviews & Moderation Policy (V1.3 Sec 02 & 04) */}
        <section
          style={{
            marginTop: "24px",
            backgroundColor: dffColors.white,
            border: `1px solid ${dffColors.border}`,
            borderRadius: "8px",
            padding: "24px",
          }}
        >
          <h2 style={{ margin: "0 0 6px", fontSize: "1.25rem" }}>
            Purchase-Linked Customer Reviews ({reviews.length})
          </h2>
          <p style={{ margin: "0 0 18px", fontSize: "0.8125rem", color: dffColors.mutedText }}>
            Moderation Policy: {moderationPolicy}
          </p>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
              gap: "24px",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {reviews.length === 0 ? (
                <div
                  style={{
                    padding: "16px",
                    borderRadius: "6px",
                    backgroundColor: dffColors.ivory,
                    fontSize: "0.875rem",
                    color: dffColors.mutedText,
                  }}
                >
                  No verified buyer reviews published for this SKU yet. We never display fabricated
                  star counts.
                </div>
              ) : (
                reviews.map((rev) => (
                  <article
                    key={rev.id}
                    style={{
                      padding: "14px",
                      borderRadius: "6px",
                      backgroundColor: dffColors.ivory,
                      border: `1px solid ${dffColors.border}`,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                      <strong style={{ fontSize: "0.9375rem" }}>{rev.title}</strong>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "3px", fontSize: "0.8125rem", fontWeight: 700 }}>
                        <Star size={14} fill={dffColors.brandGold} color={dffColors.brandGold} />
                        {rev.rating}/5
                      </span>
                    </div>
                    <p style={{ margin: "0 0 8px", fontSize: "0.875rem", color: dffColors.deepNavy }}>
                      {rev.comment}
                    </p>
                    <div style={{ fontSize: "0.75rem", color: dffColors.sage, fontWeight: 600 }}>
                      Verified Purchase ({rev.verified_order_id}) • {rev.customer_display_name}
                    </div>
                  </article>
                ))
              )}
            </div>

            {/* Submit Purchase-Linked Review */}
            <form
              onSubmit={handleReviewSubmit}
              style={{
                padding: "16px",
                borderRadius: "8px",
                border: `1px solid ${dffColors.border}`,
                backgroundColor: dffColors.ivory,
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              <strong style={{ fontSize: "0.9375rem" }}>Write a Verified Purchase Review</strong>
              <input
                required
                value={reviewOrderId}
                onChange={(e) => setReviewOrderId(e.target.value)}
                placeholder="Verified DFF Order ID (e.g. DFF-2026-...)"
                style={{ minHeight: "38px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
              />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 120px", gap: "8px" }}>
                <input
                  value={reviewName}
                  onChange={(e) => setReviewName(e.target.value)}
                  placeholder="Your Name (e.g. Rohan K.)"
                  style={{ minHeight: "38px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
                />
                <select
                  value={reviewRating}
                  onChange={(e) => setReviewRating(Number(e.target.value))}
                  aria-label="Rating out of 5"
                  style={{ minHeight: "38px", padding: "6px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
                >
                  <option value={5}>5 Stars</option>
                  <option value={4}>4 Stars</option>
                  <option value={3}>3 Stars</option>
                  <option value={2}>2 Stars</option>
                  <option value={1}>1 Star</option>
                </select>
              </div>
              <input
                required
                value={reviewTitle}
                onChange={(e) => setReviewTitle(e.target.value)}
                placeholder="Review headline"
                style={{ minHeight: "38px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
              />
              <textarea
                required
                rows={2}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Share your honest feedback on kernel grade, freshness, and packaging..."
                style={{ padding: "8px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
              />
              <button
                type="submit"
                style={{
                  minHeight: "42px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: dffColors.brandNavy,
                  color: dffColors.white,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Verify Order &amp; Submit Review
              </button>
              {reviewStatus && (
                <div
                  style={{
                    fontSize: "0.8125rem",
                    color: reviewStatus.ok ? dffColors.sage : "#B91C1C",
                    fontWeight: 600,
                  }}
                >
                  {reviewStatus.text}
                </div>
              )}
            </form>
          </div>
        </section>
      </main>

      {/* Sticky Bottom Express Buy Bar (Mobile & Scrolling Thumb-Zone) */}
      {!isOutOfStock && (
        <div
          style={{
            position: "sticky",
            bottom: 0,
            zIndex: 25,
            backgroundColor: dffColors.white,
            borderTop: `1px solid ${dffColors.border}`,
            boxShadow: "0 -6px 20px rgba(2, 5, 21, 0.08)",
            padding: "10px 20px",
          }}
        >
          <div
            style={{
              maxWidth: "1160px",
              margin: "0 auto",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              flexWrap: "wrap",
            }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: "0.9375rem", color: dffColors.brandNavy }}>
                {product.name} ({variant.label})
              </div>
              <div style={{ fontSize: "0.8125rem", color: dffColors.sage, fontWeight: 600 }}>
                {formatPaiseToInr(variant.pricePaise)} • {formatPaiseToInr(per100gPaise)} / 100g • Razorpay UPI &amp; COD
              </div>
            </div>
            <div style={{ display: "flex", gap: "8px", flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => {
                  updateQuantity(lineTemplate, qtyInCart > 0 ? qtyInCart + 1 : 1);
                  openDrawer();
                }}
                style={{
                  minHeight: "42px",
                  padding: "0 14px",
                  borderRadius: "6px",
                  border: `1.5px solid ${dffColors.brandNavy}`,
                  backgroundColor: dffColors.white,
                  color: dffColors.brandNavy,
                  fontWeight: 700,
                  fontSize: "0.875rem",
                  cursor: "pointer",
                }}
              >
                {qtyInCart > 0 ? `In Cart (${qtyInCart}) +` : "Add to Cart"}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (qtyInCart === 0) updateQuantity(lineTemplate, 1);
                  router.push("/checkout");
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  minHeight: "42px",
                  padding: "0 16px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: dffColors.brandNavy,
                  color: dffColors.white,
                  fontWeight: 700,
                  fontSize: "0.875rem",
                  cursor: "pointer",
                }}
              >
                <Zap size={14} color={dffColors.brandGold} /> Buy Now
              </button>
            </div>
          </div>
        </div>
      )}
    </StorefrontShell>
  );
}
