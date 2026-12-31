"use client";

import Link from "next/link";
import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { formatPaiseToInr } from "@dff/validation";
import { computePer100gPaise, type StorefrontProduct } from "@/lib/catalogue";
import { findBestValueVariantId } from "@/lib/trust-helpers";
import { useCart } from "./CartContext";
import { PackVisual } from "./PackVisual";

interface ProductTileProps {
  product: StorefrontProduct;
}

/**
 * V3 ProductTile (V3-01 / V3-02):
 * - Displays authentic branded pouch artwork, variant pack selector with Best Value indicator,
 *   legitimate MRP/selling price, per-100g unit price, and stock state.
 * - Switching variant preserves other cart lines (never wipes existing pack quantities).
 * - Quick-add transitions to quantity stepper with accessible live announcement.
 */
export function ProductTile({ product }: ProductTileProps) {
  const [selectedVariantId, setSelectedVariantId] = useState(product.variants[0]?.id ?? "");
  const { getVariantQty, updateQuantity } = useCart();

  const variant =
    product.variants.find((v) => v.id === selectedVariantId) ?? product.variants[0];

  if (!variant) return null;

  const qtyInCart = getVariantQty(variant.id);
  const per100gPaise = computePer100gPaise(variant.pricePaise, variant.netWeightG);
  const isOutOfStock = variant.availableQty <= 0;
  const savingsPct = Math.round(((variant.mrpPaise - variant.pricePaise) / variant.mrpPaise) * 100);
  const bestValueId = findBestValueVariantId(product.variants);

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
    <article
      style={{
        backgroundColor: dffColors.white,
        border: `1px solid ${dffColors.border}`,
        borderRadius: "8px",
        padding: "16px",
        display: "flex",
        flexDirection: "column",
        gap: "12px",
      }}
    >
      {/* Authentic Branded Stand-Up Pouch Visual */}
      <Link
        href={`/products/${product.slug}`}
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          minHeight: "184px",
          borderRadius: "6px",
          backgroundColor: product.accentBg,
          padding: "10px 12px",
          border: `1px solid ${dffColors.border}`,
          textDecoration: "none",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px" }}>
          <span
            style={{
              fontSize: "0.7rem",
              fontWeight: 700,
              color: dffColors.brandNavy,
              backgroundColor: dffColors.white,
              padding: "2px 8px",
              borderRadius: "4px",
              border: `1px solid ${dffColors.border}`,
            }}
          >
            {product.category}
          </span>
          {savingsPct > 0 && (
            <span
              style={{
                fontSize: "0.7rem",
                fontWeight: 700,
                color: dffColors.white,
                backgroundColor: dffColors.sage,
                padding: "2px 8px",
                borderRadius: "4px",
              }}
            >
              Save {savingsPct}%
            </span>
          )}
        </div>
        <PackVisual product={product} variant={variant} view="front" compact />
        <div style={{ fontSize: "0.72rem", color: dffColors.mutedText, textAlign: "center" }}>
          {product.disclosure.grade} • {product.disclosure.origin.split("(")[0]?.trim()}
        </div>
      </Link>

      <div>
        <Link
          href={`/products/${product.slug}`}
          style={{ fontWeight: 700, fontSize: "1rem", color: dffColors.brandNavy }}
        >
          {product.name}
        </Link>
        <p style={{ margin: "4px 0 0", fontSize: "0.8125rem", color: dffColors.mutedText }}>
          {product.shortDescription}
        </p>
      </div>

      {/* Pack Variant Selector with Honest Best-Value per 100g Marker */}
      <div role="group" aria-label={`Pack size for ${product.name}`} style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
        {product.variants.map((v) => {
          const active = v.id === variant.id;
          const vQty = getVariantQty(v.id);
          const isBestValue = v.id === bestValueId;
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => setSelectedVariantId(v.id)}
              aria-pressed={active}
              style={{
                minHeight: "36px",
                padding: "4px 10px",
                borderRadius: "6px",
                border: active ? `1.5px solid ${dffColors.brandNavy}` : `1px solid ${dffColors.border}`,
                backgroundColor: active ? dffColors.champagne : dffColors.white,
                color: dffColors.brandNavy,
                fontSize: "0.8125rem",
                fontWeight: active ? 700 : 500,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              {v.label}
              {vQty > 0 ? ` (${vQty})` : ""}
              {isBestValue && (
                <span
                  style={{
                    fontSize: "0.625rem",
                    fontWeight: 700,
                    padding: "1px 4px",
                    borderRadius: "4px",
                    backgroundColor: "#EEF5EF",
                    color: dffColors.sage,
                  }}
                >
                  Best /100g
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Price & Per-100g Transparency */}
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "8px" }}>
        <div>
          <span style={{ fontSize: "1.125rem", fontWeight: 700 }}>
            {formatPaiseToInr(variant.pricePaise)}
          </span>{" "}
          <span
            style={{
              fontSize: "0.8125rem",
              color: dffColors.mutedText,
              textDecoration: "line-through",
            }}
          >
            {formatPaiseToInr(variant.mrpPaise)}
          </span>
        </div>
        <span style={{ fontSize: "0.75rem", color: dffColors.mutedText }}>
          {formatPaiseToInr(per100gPaise)} / 100g
        </span>
      </div>

      {/* Quick Add or Quantity Stepper */}
      <div style={{ marginTop: "auto" }} aria-live="polite">
        {isOutOfStock ? (
          <button
            type="button"
            disabled
            style={{
              width: "100%",
              minHeight: "44px",
              borderRadius: "6px",
              border: `1px solid ${dffColors.border}`,
              backgroundColor: dffColors.ivory,
              color: dffColors.mutedText,
              fontWeight: 600,
              cursor: "not-allowed",
            }}
          >
            Out of Stock ({variant.label})
          </button>
        ) : qtyInCart === 0 ? (
          <button
            type="button"
            onClick={() => updateQuantity(lineTemplate, 1)}
            style={{
              width: "100%",
              minHeight: "44px",
              borderRadius: "6px",
              border: "none",
              backgroundColor: dffColors.brandNavy,
              color: dffColors.white,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Add {variant.label}
          </button>
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              minHeight: "44px",
              borderRadius: "6px",
              border: `1.5px solid ${dffColors.brandNavy}`,
              backgroundColor: dffColors.ivory,
              padding: "0 6px",
            }}
          >
            <button
              type="button"
              onClick={() => updateQuantity(lineTemplate, qtyInCart - 1)}
              aria-label={`Decrease quantity of ${product.name} ${variant.label}`}
              style={{
                minWidth: "36px",
                minHeight: "36px",
                border: "none",
                background: "transparent",
                cursor: "pointer",
              }}
            >
              <Minus size={16} />
            </button>
            <span style={{ fontWeight: 700, fontSize: "0.9375rem" }}>
              {qtyInCart} in cart
            </span>
            <button
              type="button"
              onClick={() => updateQuantity(lineTemplate, qtyInCart + 1)}
              aria-label={`Increase quantity of ${product.name} ${variant.label}`}
              style={{
                minWidth: "36px",
                minHeight: "36px",
                border: "none",
                background: "transparent",
                cursor: "pointer",
              }}
            >
              <Plus size={16} />
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
