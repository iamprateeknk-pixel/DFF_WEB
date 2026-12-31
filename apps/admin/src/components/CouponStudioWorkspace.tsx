import { useCallback, useEffect, useState } from "react";
import { Image as ImageIcon, Monitor, PauseCircle, ShieldCheck, Smartphone, Tag } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { contrastRatio, meetsWcagAA } from "@dff/ui";
import { formatPaiseToInr } from "@dff/validation";
import { adminFetch, type AdminStaffSession } from "../lib/admin-api";

interface PromotionReportRow {
  code: string;
  status: string;
  visibility: string;
  impressions: number;
  code_copies: number;
  apply_attempts: number;
  redeemed_orders: number;
  discount_cost_paise: number;
}

const ALL_PLACEMENTS = [
  "announcement",
  "homepage",
  "category",
  "product",
  "cart",
  "checkout",
  "account_rewards",
] as const;

export function CouponStudioWorkspace({ session }: { session: AdminStaffSession }) {
  const [code, setCode] = useState("WELCOME10");
  const [discountType, setDiscountType] = useState<
    "percentage" | "fixed" | "free_shipping" | "first_order" | "bundle_qty"
  >("percentage");
  const [discountVal, setDiscountVal] = useState(1000); // 1000 bps = 10%
  const [visualMode, setVisualMode] = useState<"with-image" | "text-only">("with-image");
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");
  const [headline, setHeadline] = useState("10% off your first Dry Fruit Farm order");
  const [terms, setTerms] = useState("Min spend ₹500 • Max discount ₹250 • Valid online");
  const [altText, setAltText] = useState("Jaipur & Jodhpur Harvest Gifting Edition");
  const [focalX, setFocalX] = useState(50);
  const [focalY, setFocalY] = useState(45);
  const [cropDesktop, setCropDesktop] = useState("16:5");
  const [cropMobile, setCropMobile] = useState("4:3");
  const [bgHex, setBgHex] = useState("#EFE3CB");
  const [textHex, setTextHex] = useState("#020515");
  const [placements, setPlacements] = useState<string[]>(["homepage", "cart"]);
  const [minSpendRs, setMinSpendRs] = useState(500);
  const [maxDiscountRs, setMaxDiscountRs] = useState(250);
  const [visibility, setVisibility] = useState<"public" | "private">("public");

  const [reports, setReports] = useState<PromotionReportRow[]>([]);
  const [studioMsg, setStudioMsg] = useState<string | null>(null);

  const loadPromotions = useCallback(async () => {
    const res = await adminFetch<{ reports: PromotionReportRow[] }>("/v1/admin/promotions", session);
    if (res.ok) {
      setReports(res.data.reports);
    }
  }, [session]);

  useEffect(() => {
    void loadPromotions();
  }, [loadPromotions]);

  let ratio = 15.2;
  let contrastPass = true;
  try {
    ratio = contrastRatio(textHex, bgHex);
    contrastPass = meetsWcagAA(textHex, bgHex);
  } catch {
    contrastPass = false;
  }

  const togglePlacement = (p: string) => {
    setPlacements((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  };

  const handleSavePromotion = async (publishImmediately: boolean) => {
    if (!contrastPass) {
      setStudioMsg("Blocked (C03): Custom colors fail WCAG 2.2 AA 4.5:1 contrast minimum.");
      return;
    }
    const res = await adminFetch<{ promotion: { code: string; status: string } }>(
      "/v1/admin/promotions",
      session,
      {
        method: "POST",
        body: JSON.stringify({
          code,
          type: discountType,
          value: discountVal,
          min_spend_paise: minSpendRs * 100,
          max_discount_paise: maxDiscountRs > 0 ? maxDiscountRs * 100 : null,
          visibility,
          placements,
          status: publishImmediately ? "active" : "draft",
          creative: {
            mode: visualMode,
            headline,
            terms,
            alt_text: altText,
            focal_point_x: focalX,
            focal_point_y: focalY,
            crop_desktop: cropDesktop,
            crop_mobile: cropMobile,
            bg_hex: bgHex,
            text_hex: textHex,
          },
        }),
      },
    );
    if (res.ok) {
      setStudioMsg(
        `Saved ${res.data.promotion.code} (${res.data.promotion.status}) to Commerce API.`,
      );
      void loadPromotions();
    } else {
      setStudioMsg(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const handleEmergencyPause = async (targetCode: string) => {
    const res = await adminFetch(
      `/v1/admin/promotions/${encodeURIComponent(targetCode)}/pause`,
      session,
      { method: "POST" },
    );
    if (res.ok) {
      setStudioMsg(`Emergency paused ${targetCode} — new redemptions blocked immediately (C12).`);
      void loadPromotions();
    } else {
      setStudioMsg(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const handlePublishCode = async (targetCode: string) => {
    const res = await adminFetch(
      `/v1/admin/promotions/${encodeURIComponent(targetCode)}/publish`,
      session,
      { method: "POST" },
    );
    if (res.ok) {
      setStudioMsg(`Published ${targetCode} live.`);
      void loadPromotions();
    } else {
      setStudioMsg(`Rejected (${res.status}): ${res.message}`);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "20px" }}>
        {/* No-Code Editor Controls (C01 / C02 / C03) */}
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
              No-Code Coupon &amp; Campaign Studio (C01–C12)
            </h2>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) minmax(0, 96px)", gap: "8px" }}>
            <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.75rem", fontWeight: 600, minWidth: 0 }}>
              Coupon Code
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: "36px", padding: "6px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.75rem", fontWeight: 600, minWidth: 0 }}>
              Rule Type
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as typeof discountType)}
                style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: "36px", padding: "6px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
              >
                <option value="percentage">Percentage (bps)</option>
                <option value="fixed">Fixed (paise)</option>
                <option value="free_shipping">Free Shipping</option>
                <option value="first_order">First Order</option>
                <option value="bundle_qty">Bundle Qty</option>
              </select>
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.75rem", fontWeight: 600, minWidth: 0 }}>
              Value
              <input
                type="number"
                value={discountVal}
                onChange={(e) => setDiscountVal(Number(e.target.value) || 0)}
                style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: "36px", padding: "6px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
              />
            </label>
          </div>

          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              onClick={() => setVisualMode("with-image")}
              style={{
                flex: 1,
                minHeight: "38px",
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
                minHeight: "38px",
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

          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.75rem", fontWeight: 600 }}>
            Headline
            <input
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              style={{ minHeight: "36px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
            />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.75rem", fontWeight: 600 }}>
            Accessible Terms (Never baked solely into image)
            <input
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              style={{ minHeight: "36px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
            />
          </label>

          {/* C03 Visual Focal Point, Crop & Accessible Contrast Controls */}
          {visualMode === "with-image" && (
            <div style={{ padding: "10px", borderRadius: "6px", backgroundColor: dffColors.ivory, border: `1px solid ${dffColors.border}`, display: "grid", gap: "8px" }}>
              <div style={{ fontSize: "0.75rem", fontWeight: 700 }}>
                C03 Artwork Crop &amp; Focal Point Controls
              </div>
              <input
                value={altText}
                onChange={(e) => setAltText(e.target.value)}
                placeholder="Accessible Image Alt Text"
                style={{ minHeight: "34px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.75rem" }}
              />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "6px", fontSize: "0.7rem" }}>
                <label>
                  Focal X ({focalX}%)
                  <input type="range" min={0} max={100} value={focalX} onChange={(e) => setFocalX(Number(e.target.value))} style={{ width: "100%" }} />
                </label>
                <label>
                  Focal Y ({focalY}%)
                  <input type="range" min={0} max={100} value={focalY} onChange={(e) => setFocalY(Number(e.target.value))} style={{ width: "100%" }} />
                </label>
                <label>
                  Desktop Crop
                  <select value={cropDesktop} onChange={(e) => setCropDesktop(e.target.value)} style={{ width: "100%", minHeight: "28px" }}>
                    <option value="16:5">16:5</option>
                    <option value="21:9">21:9</option>
                  </select>
                </label>
                <label>
                  Mobile Crop
                  <select value={cropMobile} onChange={(e) => setCropMobile(e.target.value)} style={{ width: "100%", minHeight: "28px" }}>
                    <option value="4:3">4:3</option>
                    <option value="1:1">1:1</option>
                  </select>
                </label>
              </div>
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(92px, 1fr))", gap: "8px" }}>
            <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.7rem", fontWeight: 600, minWidth: 0 }}>
              Min (₹)
              <input type="number" value={minSpendRs} onChange={(e) => setMinSpendRs(Number(e.target.value) || 0)} style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: "34px", padding: "4px 6px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.7rem", fontWeight: 600, minWidth: 0 }}>
              Cap (₹)
              <input type="number" value={maxDiscountRs} onChange={(e) => setMaxDiscountRs(Number(e.target.value) || 0)} style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: "34px", padding: "4px 6px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.7rem", fontWeight: 600, minWidth: 0 }}>
              Scope
              <select value={visibility} onChange={(e) => setVisibility(e.target.value as "public" | "private")} style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: "34px", padding: "4px 6px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}>
                <option value="public">Public</option>
                <option value="private">Private</option>
              </select>
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.7rem", fontWeight: 600, minWidth: 0 }}>
              BG Hex
              <input value={bgHex} onChange={(e) => setBgHex(e.target.value)} style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: "34px", padding: "4px 6px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.7rem", fontWeight: 600, minWidth: 0 }}>
              Text Hex
              <input value={textHex} onChange={(e) => setTextHex(e.target.value)} style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: "34px", padding: "4px 6px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }} />
            </label>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", fontSize: "0.7rem" }}>
            {ALL_PLACEMENTS.map((p) => (
              <label key={p} style={{ display: "inline-flex", alignItems: "center", gap: "4px", padding: "3px 6px", borderRadius: "4px", backgroundColor: dffColors.ivory, border: `1px solid ${dffColors.border}`, cursor: "pointer" }}>
                <input type="checkbox" checked={placements.includes(p)} onChange={() => togglePlacement(p)} />
                {p}
              </label>
            ))}
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => void handleSavePromotion(false)}
              style={{ flex: 1, minHeight: "38px", borderRadius: "6px", border: `1px solid ${dffColors.brandNavy}`, backgroundColor: dffColors.ivory, fontWeight: 600, cursor: "pointer" }}
            >
              Save Draft (Marketing)
            </button>
            <button
              type="button"
              onClick={() => void handleSavePromotion(true)}
              style={{ flex: 1, minHeight: "38px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}
            >
              Approve &amp; Publish Live
            </button>
          </div>

          {studioMsg && (
            <div style={{ fontSize: "0.8125rem", color: studioMsg.includes("Blocked") || studioMsg.includes("Rejected") ? "#B91C1C" : dffColors.sage, fontWeight: 600 }}>
              {studioMsg}
            </div>
          )}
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

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "0.75rem",
              color: contrastPass ? dffColors.sage : "#B91C1C",
              marginBottom: "12px",
            }}
          >
            <ShieldCheck size={14} />
            WCAG 2.2 AA Contrast Check:{" "}
            <strong>
              {ratio}:1 ({contrastPass ? "PASS" : "FAIL — Publish Blocked"})
            </strong>
          </div>

          <div
            style={{
              maxWidth: previewDevice === "mobile" ? "340px" : "100%",
              margin: "0 auto",
              backgroundColor: contrastPass ? bgHex : dffColors.champagne,
              color: contrastPass ? textHex : dffColors.brandNavy,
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
              <p style={{ margin: "0 0 10px", fontSize: "0.8125rem" }}>{terms}</p>
              <div style={{ fontSize: "0.75rem", opacity: 0.85, marginBottom: "10px" }}>
                Server rule: Min ₹{minSpendRs} • Cap ₹{maxDiscountRs} • Placements: {placements.join(", ")}
              </div>
              <code
                style={{
                  backgroundColor: dffColors.white,
                  color: dffColors.brandNavy,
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
                  textAlign: "center",
                  padding: "8px",
                }}
              >
                <ImageIcon size={20} color={dffColors.brandGold} />
                <span>
                  {previewDevice === "mobile" ? `Mobile (${cropMobile})` : `Desktop (${cropDesktop})`}{" "}
                  • Focal ({focalX}%, {focalY}%)
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Live Campaign Telemetry & Emergency Pause Table (V1.3 Sec 26 Reporting) */}
      <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
        <h3 style={{ margin: "0 0 12px", fontSize: "1rem" }}>
          Active Campaigns, Telemetry &amp; Emergency Pause (C12)
        </h3>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${dffColors.border}`, textAlign: "left" }}>
                <th style={{ padding: "8px" }}>Code</th>
                <th style={{ padding: "8px" }}>Status</th>
                <th style={{ padding: "8px" }}>Scope</th>
                <th style={{ padding: "8px" }}>Impressions</th>
                <th style={{ padding: "8px" }}>Copies</th>
                <th style={{ padding: "8px" }}>Apply Attempts</th>
                <th style={{ padding: "8px" }}>Redeemed</th>
                <th style={{ padding: "8px" }}>Discount Cost</th>
                <th style={{ padding: "8px" }}>Controls</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((r) => (
                <tr key={r.code} style={{ borderBottom: `1px solid ${dffColors.border}` }}>
                  <td style={{ padding: "8px", fontWeight: 700 }}><code>{r.code}</code></td>
                  <td style={{ padding: "8px" }}>{r.status}</td>
                  <td style={{ padding: "8px" }}>{r.visibility}</td>
                  <td style={{ padding: "8px" }}>{r.impressions}</td>
                  <td style={{ padding: "8px" }}>{r.code_copies}</td>
                  <td style={{ padding: "8px" }}>{r.apply_attempts}</td>
                  <td style={{ padding: "8px" }}>{r.redeemed_orders}</td>
                  <td style={{ padding: "8px" }}>{formatPaiseToInr(r.discount_cost_paise)}</td>
                  <td style={{ padding: "8px", display: "flex", gap: "6px" }}>
                    {r.status !== "active" ? (
                      <button
                        type="button"
                        onClick={() => void handlePublishCode(r.code)}
                        style={{ minHeight: "28px", padding: "2px 8px", borderRadius: "4px", border: "none", backgroundColor: dffColors.sage, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}
                      >
                        Publish
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleEmergencyPause(r.code)}
                        style={{ display: "inline-flex", alignItems: "center", gap: "4px", minHeight: "28px", padding: "2px 8px", borderRadius: "4px", border: "none", backgroundColor: "#DC2626", color: dffColors.white, fontWeight: 600, cursor: "pointer" }}
                      >
                        <PauseCircle size={12} /> Pause
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
