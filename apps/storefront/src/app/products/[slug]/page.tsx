"use client";

import { use, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Minus, Plus, ShieldCheck } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { formatPaiseToInr } from "@dff/validation";
import { StorefrontShell } from "@/components/StorefrontShell";
import { useCart } from "@/components/CartContext";
import { computePer100gPaise, findProductBySlug } from "@/lib/catalogue";

export default function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);
  const product = findProductBySlug(slug);
  const { getVariantQty, updateQuantity, openDrawer } = useCart();
  const [selectedVariantId, setSelectedVariantId] = useState(product?.variants[0]?.id ?? "");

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

  return (
    <StorefrontShell>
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
          {/* Pack-Shot Gallery Frame */}
          <div
            style={{
              backgroundColor: product.accentBg,
              border: `1px solid ${dffColors.border}`,
              borderRadius: "8px",
              padding: "28px",
              minHeight: "340px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <span
              style={{
                alignSelf: "flex-start",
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
            <div>
              <p style={{ margin: 0, fontWeight: 700, fontSize: "1.125rem" }}>
                Original Pack Photography Slot
              </p>
              <p style={{ margin: "6px 0 0", fontSize: "0.875rem", color: dffColors.mutedText }}>
                Front pack, back nutrition label, kernel close-up, and size reference (no AI
                misleading packaging).
              </p>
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
            <p style={{ margin: "0 0 6px", fontSize: "0.8125rem", color: dffColors.mutedText }}>
              Origin: {product.disclosure.origin} • SKU: {variant.sku}
            </p>
            <h1 style={{ margin: "0 0 10px", fontSize: "1.625rem" }}>{product.name}</h1>
            <p style={{ margin: "0 0 18px", color: dffColors.mutedText }}>
              {product.shortDescription}
            </p>

            <div style={{ marginBottom: "18px" }}>
              <div style={{ fontSize: "0.8125rem", fontWeight: 700, marginBottom: "8px" }}>
                Select Pack Weight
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

            <div style={{ display: "flex", alignItems: "baseline", gap: "12px", marginBottom: "18px" }}>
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
                {formatPaiseToInr(per100gPaise)} / 100g (Incl. GST)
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
              <button
                type="button"
                onClick={() => {
                  updateQuantity(lineTemplate, 1);
                  openDrawer();
                }}
                style={{
                  width: "100%",
                  minHeight: "48px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: dffColors.brandNavy,
                  color: dffColors.white,
                  fontWeight: 700,
                  fontSize: "1rem",
                  cursor: "pointer",
                }}
              >
                Add {variant.label} to Cart
              </button>
            ) : (
              <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                <div
                  style={{
                    flex: 1,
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
                  onClick={openDrawer}
                  style={{
                    minHeight: "48px",
                    padding: "0 18px",
                    borderRadius: "6px",
                    border: "none",
                    backgroundColor: dffColors.brandGold,
                    color: dffColors.brandNavy,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  View Cart
                </button>
              </div>
            )}

            <p style={{ margin: "12px 0 0", fontSize: "0.8125rem", color: dffColors.mutedText }}>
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
      </main>
    </StorefrontShell>
  );
}
