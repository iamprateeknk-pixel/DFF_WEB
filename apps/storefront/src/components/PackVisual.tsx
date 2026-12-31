"use client";

import { dffColors } from "@dff/design-tokens";
import { formatPaiseToInr } from "@dff/validation";
import { computePer100gPaise, type ProductVariant, type StorefrontProduct } from "@/lib/catalogue";

interface PackVisualProps {
  product: StorefrontProduct;
  variant: ProductVariant;
  view?: "front" | "back_label" | "closeup" | "size_ref";
  compact?: boolean;
}

/**
 * Authentic Branded Packaging & Label Artwork (Zero AI-Generated Food Photos).
 * Inspired by The Whole Truth's front-of-pack radical transparency & Farmley's grade clarity.
 * Renders crisp vector stand-up pouch, FSSAI nutrition panel, purity check, or pack-value bars.
 */
export function PackVisual({
  product,
  variant,
  view = "front",
  compact = false,
}: PackVisualProps) {
  const originShort = product.disclosure.origin.split("(")[0]?.trim() ?? product.disclosure.origin;
  const per100g = computePer100gPaise(variant.pricePaise, variant.netWeightG);
  const n = product.disclosure.nutritionPer100g;

  if (view === "back_label") {
    return (
      <div
        role="img"
        aria-label={`Back nutrition and FSSAI label for ${product.name} ${variant.label}`}
        style={{
          backgroundColor: dffColors.white,
          border: `1.5px solid ${dffColors.brandNavy}`,
          borderRadius: "8px",
          padding: "16px",
          maxWidth: "360px",
          margin: "0 auto",
          width: "100%",
          boxSizing: "border-box",
          color: dffColors.brandNavy,
          boxShadow: "0 4px 14px rgba(2, 5, 21, 0.06)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderBottom: `2px solid ${dffColors.brandNavy}`,
            paddingBottom: "6px",
            marginBottom: "10px",
          }}
        >
          <strong style={{ fontSize: "0.875rem", letterSpacing: "0.03em" }}>
            NUTRITION FACTS (Per 100g)
          </strong>
          <span
            style={{
              fontSize: "0.6875rem",
              fontWeight: 700,
              padding: "2px 6px",
              borderRadius: "4px",
              backgroundColor: "#EEF5EF",
              color: dffColors.sage,
            }}
          >
            FSSAI Verified
          </span>
        </div>
        <div style={{ display: "grid", gap: "5px", fontSize: "0.78rem", marginBottom: "10px" }}>
          {[
            ["Energy", `${n.energyKcal} kcal`],
            ["Protein", `${n.proteinG} g`],
            ["Total Carbohydrates", `${n.carbsG} g`],
            ["Dietary Fiber", `${n.fiberG} g`],
            ["Natural Fats", `${n.fatG} g`],
          ].map(([k, v]) => (
            <div
              key={k}
              style={{
                display: "flex",
                justifyContent: "space-between",
                borderBottom: `1px solid ${dffColors.border}`,
                paddingBottom: "3px",
              }}
            >
              <span>{k}</span>
              <strong>{v}</strong>
            </div>
          ))}
        </div>
        <div style={{ fontSize: "0.72rem", color: dffColors.deepNavy, lineHeight: 1.45 }}>
          <div>
            <strong>Ingredients:</strong> {product.disclosure.ingredients}
          </div>
          <div style={{ marginTop: "4px" }}>
            <strong>Net Wt:</strong> {variant.netWeightG} g • <strong>Packed Gross:</strong>{" "}
            {variant.grossWeightG} g • <strong>HSN:</strong> {variant.hsnCode}
          </div>
          <div style={{ marginTop: "4px", color: dffColors.mutedText }}>
            Packed by Chirasvi Retail Pvt. Ltd., Jaipur (302001) • Verified{" "}
            {product.disclosure.fssaiVerifiedDate}
          </div>
        </div>
      </div>
    );
  }

  if (view === "closeup") {
    return (
      <div
        role="img"
        aria-label={`Clean-label purity and zero adulteration breakdown for ${product.name}`}
        style={{
          backgroundColor: dffColors.white,
          border: `1.5px solid ${dffColors.sage}`,
          borderRadius: "8px",
          padding: "16px",
          maxWidth: "380px",
          margin: "0 auto",
          width: "100%",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            fontSize: "0.75rem",
            fontWeight: 700,
            color: dffColors.sage,
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            marginBottom: "8px",
          }}
        >
          Clean-Label Radical Transparency Check
        </div>
        <div style={{ fontWeight: 700, fontSize: "0.95rem", color: dffColors.brandNavy, marginBottom: "10px" }}>
          {product.disclosure.grade} — {originShort}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", fontSize: "0.75rem" }}>
          <div style={{ padding: "8px", borderRadius: "6px", backgroundColor: "#EEF5EF" }}>
            <strong style={{ color: dffColors.sage }}>100% What&apos;s Inside</strong>
            <ul style={{ margin: "6px 0 0", paddingLeft: "14px", color: dffColors.deepNavy }}>
              <li>Single-grade whole kernels</li>
              <li>Natural unbleached skin</li>
              <li>Nitrogen-flushed freshness</li>
            </ul>
          </div>
          <div style={{ padding: "8px", borderRadius: "6px", backgroundColor: "#FEF2F2" }}>
            <strong style={{ color: "#991B1B" }}>0% Never Added</strong>
            <ul style={{ margin: "6px 0 0", paddingLeft: "14px", color: dffColors.deepNavy }}>
              <li>Zero mineral oil / polish</li>
              <li>Zero sulphur bleaching</li>
              <li>Zero sugar glaze or salt</li>
            </ul>
          </div>
        </div>
      </div>
    );
  }

  if (view === "size_ref") {
    const maxWeight = Math.max(...product.variants.map((v) => v.netWeightG), 1000);
    return (
      <div
        role="img"
        aria-label={`Pack size and per-100g value comparison for ${product.name}`}
        style={{
          backgroundColor: dffColors.white,
          border: `1.5px solid ${dffColors.brandNavy}`,
          borderRadius: "8px",
          padding: "16px",
          maxWidth: "380px",
          margin: "0 auto",
          width: "100%",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            fontSize: "0.75rem",
            fontWeight: 700,
            color: dffColors.brandNavy,
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            marginBottom: "10px",
          }}
        >
          Honest Pack Size &amp; Per-100g Value Guide
        </div>
        <div style={{ display: "grid", gap: "8px" }}>
          {product.variants.map((v) => {
            const p100 = computePer100gPaise(v.pricePaise, v.netWeightG);
            const pct = Math.max(25, Math.round((v.netWeightG / maxWeight) * 100));
            const isSelected = v.id === variant.id;
            return (
              <div
                key={v.id}
                style={{
                  padding: "6px 8px",
                  borderRadius: "6px",
                  backgroundColor: isSelected ? dffColors.champagne : dffColors.ivory,
                  border: isSelected
                    ? `1.5px solid ${dffColors.brandNavy}`
                    : `1px solid ${dffColors.border}`,
                  fontSize: "0.75rem",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700 }}>
                  <span>
                    {v.label} (Gross {v.grossWeightG}g)
                  </span>
                  <span>
                    {formatPaiseToInr(p100)} / 100g
                  </span>
                </div>
                <div
                  style={{
                    height: "6px",
                    marginTop: "5px",
                    borderRadius: "999px",
                    backgroundColor: dffColors.border,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${pct}%`,
                      height: "100%",
                      backgroundColor: isSelected ? dffColors.brandNavy : dffColors.brandGold,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Default: Front Heritage Stand-Up Pouch Artwork (or real studio photo when product.imageUrl is configured)
  const pouchWidth = compact ? 112 : 168;
  const pouchHeight = compact ? 132 : 200;

  // Split long product titles cleanly across 2 balanced lines inside the SVG label window
  const words = product.name.split(" ");
  let titleLine1 = product.name;
  let titleLine2 = "";
  if (product.name.length > 18 && words.length > 1) {
    let acc = "";
    for (const w of words) {
      if ((acc ? `${acc} ${w}` : w).length <= 18) {
        acc = acc ? `${acc} ${w}` : w;
      } else {
        titleLine2 = titleLine2 ? `${titleLine2} ${w}` : w;
      }
    }
    titleLine1 = acc || words[0]!;
    if (titleLine2.length > 20) titleLine2 = `${titleLine2.slice(0, 19)}…`;
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: compact ? "12px" : "20px",
        padding: compact ? "4px 0" : "8px 0",
      }}
    >
      {product.imageUrl ? (
        <img
          src={product.imageUrl}
          alt={`Dry Fruit Farm ${product.name} ${variant.label}`}
          width={pouchWidth}
          height={pouchHeight}
          style={{
            objectFit: "contain",
            borderRadius: "8px",
            maxWidth: `${pouchWidth}px`,
            maxHeight: `${pouchHeight}px`,
          }}
        />
      ) : (
        <svg
          width={pouchWidth}
          height={pouchHeight}
          viewBox="0 0 180 216"
          role="img"
          aria-label={`Dry Fruit Farm ${product.name} ${variant.label} airtight pouch`}
          style={{ filter: "drop-shadow(0 6px 12px rgba(2,5,21,0.14))", flexShrink: 0 }}
        >
          <defs>
            <linearGradient id={`pouch_${product.id}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0A1433" />
              <stop offset="100%" stopColor="#020515" />
            </linearGradient>
          </defs>
          {/* Stand-up pouch silhouette */}
          <path
            d="M18 14 Q18 6 26 6 L154 6 Q162 6 162 14 L170 198 Q170 210 158 210 L22 210 Q10 210 10 198 Z"
            fill={`url(#pouch_${product.id})`}
            stroke="#C8A252"
            strokeWidth="2.5"
          />
          {/* Zip-lock tear strip */}
          <line x1="20" y1="24" x2="160" y2="24" stroke="#C8A252" strokeWidth="1.2" strokeDasharray="4 3" />
          <line x1="18" y1="30" x2="162" y2="30" stroke="#475569" strokeWidth="1" />
          {/* Brand Crest */}
          <text
            x="90"
            y="49"
            textAnchor="middle"
            fill="#C8A252"
            fontSize="9.5"
            fontWeight="700"
            letterSpacing="1.6"
            fontFamily="system-ui, sans-serif"
          >
            DRY FRUIT FARM
          </text>
          <text
            x="90"
            y="60"
            textAnchor="middle"
            fill="#EFE3CB"
            fontSize="6.8"
            fontFamily="system-ui, sans-serif"
          >
            CHIRASVI RETAIL • JAIPUR
          </text>
          {/* Center Heritage Label Window */}
          <rect x="22" y="68" width="136" height="90" rx="8" fill="#FAF8F2" stroke="#C8A252" strokeWidth="1.5" />
          <text
            x="90"
            y="84"
            textAnchor="middle"
            fill="#2F6B48"
            fontSize="7.2"
            fontWeight="700"
            fontFamily="system-ui, sans-serif"
          >
            {product.category.toUpperCase()}
          </text>
          <text
            x="90"
            y={titleLine2 ? "98" : "104"}
            textAnchor="middle"
            fill="#020515"
            fontSize="9.5"
            fontWeight="800"
            fontFamily="system-ui, sans-serif"
          >
            {titleLine1}
          </text>
          {titleLine2 && (
            <text
              x="90"
              y="110"
              textAnchor="middle"
              fill="#020515"
              fontSize="9.5"
              fontWeight="800"
              fontFamily="system-ui, sans-serif"
            >
              {titleLine2}
            </text>
          )}
          <text
            x="90"
            y="124"
            textAnchor="middle"
            fill="#475569"
            fontSize="7.2"
            fontFamily="system-ui, sans-serif"
          >
            {product.disclosure.grade.slice(0, 26)}
          </text>
          <rect x="44" y="133" width="92" height="17" rx="4" fill="#020515" />
          <text
            x="90"
            y="144.5"
            textAnchor="middle"
            fill="#FAF8F2"
            fontSize="8.5"
            fontWeight="700"
            fontFamily="system-ui, sans-serif"
          >
            NET WT: {variant.label.toUpperCase()}
          </text>
          {/* Bottom Trust Strip on Pouch */}
          <text
            x="90"
            y="174"
            textAnchor="middle"
            fill="#EFE3CB"
            fontSize="7.5"
            fontWeight="600"
            fontFamily="system-ui, sans-serif"
          >
            ORIGIN: {originShort.toUpperCase().slice(0, 22)}
          </text>
          <rect x="34" y="182" width="112" height="16" rx="8" fill="#2F6B48" />
          <text
            x="90"
            y="193"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="7"
            fontWeight="700"
            fontFamily="system-ui, sans-serif"
          >
            100% PURE • N2 FLUSHED
          </text>
        </svg>
      )}

      {!compact && (
        <div style={{ display: "flex", flexDirection: "column", gap: "6px", maxWidth: "220px", fontSize: "0.78rem" }}>
          <div style={{ fontWeight: 700, color: dffColors.brandNavy }}>
            Honest Front-of-Pack Spec
          </div>
          <div style={{ color: dffColors.deepNavy }}>
            <strong>Grade:</strong> {product.disclosure.grade}
          </div>
          <div style={{ color: dffColors.deepNavy }}>
            <strong>Edible Net Wt:</strong> {variant.netWeightG} g
          </div>
          <div style={{ color: dffColors.deepNavy }}>
            <strong>Per 100g:</strong> {formatPaiseToInr(per100g)}
          </div>
          <div style={{ color: dffColors.sage, fontWeight: 600 }}>
            ✓ FSSAI Verified • {product.disclosure.fssaiVerifiedDate}
          </div>
          <div style={{ fontSize: "0.7rem", color: dffColors.mutedText }}>
            Zero AI-generated food imagery — studio pack photography slots ready for production CDN.
          </div>
        </div>
      )}
    </div>
  );
}
