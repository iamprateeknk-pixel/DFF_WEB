import { useState } from "react";
import { Image as ImageIcon, Monitor, ShieldCheck, Smartphone, Tag } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { contrastRatio, meetsWcagAA } from "@dff/ui";

export function CouponStudioWorkspace() {
  const [code, setCode] = useState("WELCOME10");
  const [visualMode, setVisualMode] = useState<"with-image" | "text-only">("with-image");
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");
  const [headline, setHeadline] = useState("10% off your first Dry Fruit Farm order");
  const [terms, setTerms] = useState("Min spend ₹500 • Max discount ₹250 • Valid online");
  const [minSpendRs, setMinSpendRs] = useState(500);
  const [maxDiscountRs, setMaxDiscountRs] = useState(250);
  const [visibility, setVisibility] = useState<"public" | "private">("public");

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "20px" }}>
      {/* No-Code Editor Controls */}
      <div
        style={{
          backgroundColor: dffColors.white,
          border: `1px solid ${dffColors.border}`,
          borderRadius: "8px",
          padding: "20px",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <Tag size={18} color={dffColors.brandNavy} />
          <h2 style={{ margin: 0, fontSize: "1.125rem" }}>
            No-Code Coupon &amp; Campaign Studio (C01 / C02)
          </h2>
        </div>

        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.8125rem", fontWeight: 600 }}>
          Coupon Code
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            style={{ minHeight: "38px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
          />
        </label>

        <div style={{ display: "flex", gap: "8px" }}>
          <button
            type="button"
            onClick={() => setVisualMode("with-image")}
            style={{
              flex: 1,
              minHeight: "40px",
              borderRadius: "6px",
              border:
                visualMode === "with-image"
                  ? `2px solid ${dffColors.brandNavy}`
                  : `1px solid ${dffColors.border}`,
              backgroundColor: visualMode === "with-image" ? dffColors.champagne : dffColors.white,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            With Image (C01)
          </button>
          <button
            type="button"
            onClick={() => setVisualMode("text-only")}
            style={{
              flex: 1,
              minHeight: "40px",
              borderRadius: "6px",
              border:
                visualMode === "text-only"
                  ? `2px solid ${dffColors.brandNavy}`
                  : `1px solid ${dffColors.border}`,
              backgroundColor: visualMode === "text-only" ? dffColors.champagne : dffColors.white,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Text Only (C02)
          </button>
        </div>

        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.8125rem", fontWeight: 600 }}>
          Headline
          <input
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            style={{ minHeight: "38px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
          />
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.8125rem", fontWeight: 600 }}>
          Accessible Terms (Always rendered as real text)
          <input
            value={terms}
            onChange={(e) => setTerms(e.target.value)}
            style={{ minHeight: "38px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
          />
        </label>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px" }}>
          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.75rem", fontWeight: 600 }}>
            Min Spend (₹)
            <input
              type="number"
              value={minSpendRs}
              onChange={(e) => setMinSpendRs(Number(e.target.value) || 0)}
              style={{ minHeight: "36px", padding: "6px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.75rem", fontWeight: 600 }}>
            Max Cap (₹)
            <input
              type="number"
              value={maxDiscountRs}
              onChange={(e) => setMaxDiscountRs(Number(e.target.value) || 0)}
              style={{ minHeight: "36px", padding: "6px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.75rem", fontWeight: 600 }}>
            Visibility
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as "public" | "private")}
              style={{ minHeight: "36px", padding: "6px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
            >
              <option value="public">Public</option>
              <option value="private">Private (C05)</option>
            </select>
          </label>
        </div>
      </div>

      {/* Live Storefront Preview */}
      <div
        style={{
          backgroundColor: dffColors.white,
          border: `1px solid ${dffColors.border}`,
          borderRadius: "8px",
          padding: "20px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
          <strong>Live Storefront Preview</strong>
          <div style={{ display: "flex", gap: "6px" }}>
            <button
              type="button"
              onClick={() => setPreviewDevice("desktop")}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                minHeight: "34px",
                padding: "4px 10px",
                borderRadius: "6px",
                border: `1px solid ${dffColors.border}`,
                backgroundColor: previewDevice === "desktop" ? dffColors.champagne : dffColors.white,
                cursor: "pointer",
              }}
            >
              <Monitor size={14} /> Desktop
            </button>
            <button
              type="button"
              onClick={() => setPreviewDevice("mobile")}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                minHeight: "34px",
                padding: "4px 10px",
                borderRadius: "6px",
                border: `1px solid ${dffColors.border}`,
                backgroundColor: previewDevice === "mobile" ? dffColors.champagne : dffColors.white,
                cursor: "pointer",
              }}
            >
              <Smartphone size={14} /> Mobile
            </button>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.75rem", color: dffColors.sage, marginBottom: "12px" }}>
          <ShieldCheck size={14} />
          WCAG 2.2 AA Contrast Verified:{" "}
          <strong>
            {contrastRatio(dffColors.brandNavy, dffColors.champagne)}:1 (
            {meetsWcagAA(dffColors.brandNavy, dffColors.champagne) ? "PASS" : "FAIL"})
          </strong>
        </div>

        <div
          style={{
            maxWidth: previewDevice === "mobile" ? "340px" : "100%",
            margin: "0 auto",
            backgroundColor: dffColors.champagne,
            border: `1px solid ${dffColors.border}`,
            borderRadius: "8px",
            padding: "18px",
            display: "grid",
            gridTemplateColumns:
              visualMode === "with-image" && previewDevice === "desktop" ? "1.3fr 1fr" : "1fr",
            gap: "14px",
            alignItems: "center",
          }}
        >
          <div>
            <span
              style={{
                fontSize: "0.7rem",
                fontWeight: 700,
                backgroundColor: dffColors.brandNavy,
                color: dffColors.brandGold,
                padding: "3px 8px",
                borderRadius: "4px",
                textTransform: "uppercase",
              }}
            >
              {visibility === "public" ? "Public Offer" : "Private Scoped Offer"}
            </span>
            <h3 style={{ margin: "8px 0 4px", fontSize: "1.0625rem" }}>{headline}</h3>
            <p style={{ margin: "0 0 10px", fontSize: "0.8125rem", color: dffColors.deepNavy }}>
              {terms}
            </p>
            <div style={{ fontSize: "0.75rem", color: dffColors.mutedText, marginBottom: "10px" }}>
              Server rule: Min ₹{minSpendRs} • Cap ₹{maxDiscountRs}
            </div>
            <code
              style={{
                backgroundColor: dffColors.white,
                border: `1px dashed ${dffColors.brandNavy}`,
                padding: "5px 10px",
                borderRadius: "4px",
                fontWeight: 700,
              }}
            >
              {code}
            </code>
          </div>

          {visualMode === "with-image" && (
            <div
              style={{
                height: "110px",
                borderRadius: "6px",
                backgroundColor: dffColors.brandNavy,
                color: dffColors.champagne,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
                fontSize: "0.75rem",
                border: `1px solid ${dffColors.brandGold}`,
              }}
            >
              <ImageIcon size={20} color={dffColors.brandGold} />
              <span>R2 {previewDevice === "mobile" ? "Mobile" : "Desktop"} Artwork Crop</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
