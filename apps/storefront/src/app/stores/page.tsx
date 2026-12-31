"use client";

import { FileCheck2, Lock, MapPin, ShieldCheck, Truck } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { StorefrontShell } from "@/components/StorefrontShell";

const LOCATIONS = [
  { name: "Central Fulfillment Warehouse", city: "Jaipur, Rajasthan (PIN 302001)", role: "Primary online packing, independent QC & dispatch hub" },
  { name: "Dry Fruit Farm — Jaipur Store 1", city: "Jaipur, Rajasthan", role: "Verified retail store" },
  { name: "Dry Fruit Farm — Jaipur Store 2", city: "Jaipur, Rajasthan", role: "Verified retail store" },
  { name: "Dry Fruit Farm — Jaipur Store 3", city: "Jaipur, Rajasthan", role: "Verified retail store" },
  { name: "Dry Fruit Farm — Jaipur Store 4", city: "Jaipur, Rajasthan", role: "Verified retail store" },
  { name: "Dry Fruit Farm — Jodhpur Store 1", city: "Jodhpur, Rajasthan", role: "Verified retail store" },
  { name: "Dry Fruit Farm — Jodhpur Store 2", city: "Jodhpur, Rajasthan", role: "Verified retail store" },
];

export default function StoresAndTrustPage() {
  return (
    <StorefrontShell>
      <main style={{ maxWidth: "1120px", margin: "0 auto", padding: "24px 20px" }}>
        <h1 style={{ margin: "0 0 8px", fontSize: "1.625rem" }}>Verified Stores &amp; Trust Center</h1>
        <p style={{ margin: "0 0 24px", fontSize: "0.875rem", color: dffColors.mutedText }}>
          Operated solely by Chirasvi Retail Private Limited. Full legal disclosures, support hours,
          shipping/refund/privacy terms, and verified physical locations (V1.3 Section 02 &amp; D10).
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "16px", marginBottom: "24px" }}>
          <section
            style={{
              backgroundColor: dffColors.white,
              border: `1px solid ${dffColors.border}`,
              borderRadius: "8px",
              padding: "20px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
              <ShieldCheck size={20} color={dffColors.sage} />
              <h2 style={{ margin: 0, fontSize: "1.0625rem" }}>Legal &amp; Food Safety Disclosures</h2>
            </div>
            <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.875rem", color: dffColors.deepNavy, display: "flex", flexDirection: "column", gap: "6px" }}>
              <li><strong>Legal Entity:</strong> Chirasvi Retail Private Limited (Brand: Dry Fruit Farm)</li>
              <li><strong>Support Hours:</strong> Monday – Saturday, 10:00 AM – 7:00 PM IST</li>
              <li><strong>Food Safety:</strong> FSSAI details, batch lot expiry (FEFO), and verification dates published per SKU; returned food packs enter strict quarantine and are never auto-restocked.</li>
              <li><strong>Review Moderation:</strong> Purchase-linked reviews only — verified against completed DFF order IDs with zero fabricated counts.</li>
            </ul>
          </section>

          <section
            style={{
              backgroundColor: dffColors.white,
              border: `1px solid ${dffColors.border}`,
              borderRadius: "8px",
              padding: "20px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
              <Truck size={20} color={dffColors.brandNavy} />
              <h2 style={{ margin: 0, fontSize: "1.0625rem" }}>Shipping, Refund &amp; GST Terms</h2>
            </div>
            <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.875rem", color: dffColors.deepNavy, display: "flex", flexDirection: "column", gap: "6px" }}>
              <li><strong>Transparent Fees:</strong> Standard delivery ₹65 (FREE on orders ₹1,499+ or with coupon FREESHIP); COD fee ₹40 where courier &amp; DFF policy permit. All fees shown before payment.</li>
              <li><strong>Estimated vs. Guaranteed ETA:</strong> Shown date ranges are carrier estimates, not delivery guarantees.</li>
              <li><strong>Refunds &amp; Credit Notes:</strong> Full or partial refunds for damaged/wrong packs are reconciled against immutable GST invoices via bounded GST credit notes.</li>
            </ul>
          </section>

          <section
            style={{
              backgroundColor: dffColors.white,
              border: `1px solid ${dffColors.border}`,
              borderRadius: "8px",
              padding: "20px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
              <Lock size={20} color={dffColors.brandNavy} />
              <h2 style={{ margin: 0, fontSize: "1.0625rem" }}>Privacy &amp; Data Protection (DPDP)</h2>
            </div>
            <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.875rem", color: dffColors.deepNavy, display: "flex", flexDirection: "column", gap: "6px" }}>
              <li><strong>Data Minimization:</strong> No PIN gate on browsing; guest checkout collects only fulfillment contact details.</li>
              <li><strong>Explicit Consent:</strong> Promotional WhatsApp, SMS, and Email opt-ins default to off (never prechecked) and can be revoked anytime in My Account.</li>
              <li><strong>Erasure &amp; Statutory Retention:</strong> Self-service data export and erasure requests are available in My Account while preserving statutory GST tax records.</li>
            </ul>
          </section>
        </div>

        <h2 style={{ margin: "0 0 12px", fontSize: "1.25rem", display: "flex", alignItems: "center", gap: "8px" }}>
          <FileCheck2 size={20} color={dffColors.brandNavy} /> Central Warehouse &amp; 6 Retail Locations
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "14px" }}>
          {LOCATIONS.map((loc) => (
            <div
              key={loc.name}
              style={{
                backgroundColor: dffColors.white,
                border: `1px solid ${dffColors.border}`,
                borderRadius: "8px",
                padding: "16px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700 }}>
                <MapPin size={16} color={dffColors.brandNavy} />
                {loc.name}
              </div>
              <div style={{ fontSize: "0.8125rem", color: dffColors.mutedText, marginTop: "4px" }}>
                {loc.city} • {loc.role}
              </div>
            </div>
          ))}
        </div>
      </main>
    </StorefrontShell>
  );
}
