"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { dffColors } from "@dff/design-tokens";

export interface OfferBannerProps {
  mode: "text-only" | "with-image";
  badge: string;
  headline: string;
  terms: string;
  code: string;
  imageCaption?: string;
}

/**
 * V3 No-Code Offer Block (C01 with-image & C02 text-only).
 * Terms and eligibility are always rendered as real accessible text — never baked solely into an image.
 */
export function OfferBanner({
  mode,
  badge,
  headline,
  terms,
  code,
  imageCaption,
}: OfferBannerProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(true);
    }
  };

  return (
    <div
      style={{
        backgroundColor: dffColors.champagne,
        border: `1px solid ${dffColors.border}`,
        borderRadius: "8px",
        padding: "20px",
        display: "grid",
        gridTemplateColumns: mode === "with-image" ? "repeat(auto-fit, minmax(220px, 1fr))" : "1fr",
        gap: "16px",
        alignItems: "center",
      }}
    >
      <div>
        <span
          style={{
            display: "inline-block",
            backgroundColor: dffColors.brandNavy,
            color: dffColors.brandGold,
            fontSize: "0.75rem",
            fontWeight: 700,
            padding: "3px 8px",
            borderRadius: "4px",
            textTransform: "uppercase",
            letterSpacing: "0.06em",
          }}
        >
          {badge}
        </span>
        <h3 style={{ margin: "8px 0 4px", fontSize: "1.125rem", color: dffColors.brandNavy }}>
          {headline}
        </h3>
        <p style={{ margin: "0 0 12px", fontSize: "0.8125rem", color: dffColors.deepNavy }}>
          {terms}
        </p>
        <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
          <code
            style={{
              backgroundColor: dffColors.white,
              border: `1px dashed ${dffColors.brandNavy}`,
              padding: "6px 10px",
              borderRadius: "4px",
              fontWeight: 700,
              fontSize: "0.875rem",
            }}
          >
            {code}
          </code>
          <button
            type="button"
            onClick={handleCopy}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              minHeight: "36px",
              padding: "6px 12px",
              borderRadius: "6px",
              border: "none",
              backgroundColor: dffColors.brandNavy,
              color: dffColors.white,
              fontWeight: 600,
              fontSize: "0.8125rem",
              cursor: "pointer",
            }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? "Copied" : "Copy Code"}
          </button>
        </div>
      </div>

      {mode === "with-image" && (
        <div
          role="img"
          aria-label={imageCaption ?? "Dry Fruit Farm campaign visual"}
          style={{
            height: "120px",
            borderRadius: "6px",
            backgroundColor: dffColors.brandNavy,
            color: dffColors.champagne,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            padding: "16px",
            border: `1px solid ${dffColors.brandGold}`,
          }}
        >
          <span style={{ color: dffColors.brandGold, fontSize: "0.75rem", fontWeight: 700 }}>
            WITH-IMAGE CREATIVE SLOT
          </span>
          <span style={{ fontSize: "0.875rem", marginTop: "4px" }}>
            {imageCaption ?? "Separate desktop/mobile R2 artwork with focal-point crop"}
          </span>
        </div>
      )}
    </div>
  );
}
