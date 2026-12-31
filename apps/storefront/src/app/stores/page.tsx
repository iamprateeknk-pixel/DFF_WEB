"use client";

import { FileCheck2, Lock, MapPin, ShieldCheck, Truck } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { StorefrontShell } from "@/components/StorefrontShell";

const LOCATIONS = [
  {
    name: "Central Fulfillment Warehouse & QC Hub",
    city: "Jaipur, Rajasthan (PIN 302001)",
    hours: "Mon–Sat, 9:00 AM – 7:00 PM IST",
    role: "Online small-batch packing, independent weight/FEFO QC, 4-courier dispatch (Blue Dart, Delhivery, Shiprocket, Shipmozo)",
  },
  {
    name: "Dry Fruit Farm — Jaipur Store 1 (Flagship)",
    city: "Jaipur, Rajasthan",
    hours: "Mon–Sun, 10:00 AM – 8:30 PM IST",
    role: "Walk-in retail tasting, graded loose & sealed pouches, corporate gifting desk",
  },
  {
    name: "Dry Fruit Farm — Jaipur Store 2",
    city: "Jaipur, Rajasthan",
    hours: "Mon–Sun, 10:00 AM – 8:30 PM IST",
    role: "Verified retail store • GST invoicing & festive hampers",
  },
  {
    name: "Dry Fruit Farm — Jaipur Store 3",
    city: "Jaipur, Rajasthan",
    hours: "Mon–Sun, 10:00 AM – 8:30 PM IST",
    role: "Verified retail store • Fresh pantry refills",
  },
  {
    name: "Dry Fruit Farm — Jaipur Store 4",
    city: "Jaipur, Rajasthan",
    hours: "Mon–Sun, 10:00 AM – 8:30 PM IST",
    role: "Verified retail store • Gifting & bulk orders",
  },
  {
    name: "Dry Fruit Farm — Jodhpur Store 1",
    city: "Jodhpur, Rajasthan",
    hours: "Mon–Sun, 10:00 AM – 8:30 PM IST",
    role: "Verified retail store • Regional Marwar flagship",
  },
  {
    name: "Dry Fruit Farm — Jodhpur Store 2",
    city: "Jodhpur, Rajasthan",
    hours: "Mon–Sun, 10:00 AM – 8:30 PM IST",
    role: "Verified retail store • Fresh pantry refills & gifting",
  },
];

export default function StoresAndTrustPage() {
  return (
    <StorefrontShell>
      <main style={{ maxWidth: "1120px", margin: "0 auto", padding: "24px 20px" }}>
        <h1 style={{ margin: "0 0 8px", fontSize: "1.625rem" }}>
          Our Story, Verified Stores &amp; Trust Center
        </h1>
        <p style={{ margin: "0 0 20px", fontSize: "0.875rem", color: dffColors.mutedText }}>
          Operated solely by Chirasvi Retail Private Limited. Full legal disclosures, support hours,
          shipping/refund/privacy terms, and verified physical locations (V1.3 Section 02 &amp; D10).
        </p>

        {/* Brand Story & Radical Transparency Promise (Indian Buyer 12-Point Trust Audit) */}
        <section
          style={{
            backgroundColor: dffColors.brandNavy,
            color: dffColors.white,
            borderRadius: "8px",
            padding: "24px",
            marginBottom: "24px",
          }}
        >
          <div style={{ fontSize: "0.75rem", fontWeight: 700, color: dffColors.brandGold, textTransform: "uppercase", letterSpacing: "0.08em" }}>
            About Chirasvi Retail Private Limited • Dry Fruit Farm
          </div>
          <h2 style={{ margin: "6px 0 10px", fontSize: "1.375rem", color: dffColors.white }}>
            Why We Built an Honest Dry Fruits Store From Jaipur &amp; Jodhpur
          </h2>
          <p style={{ margin: "0 0 12px", fontSize: "0.9rem", color: dffColors.champagne, maxWidth: "820px", lineHeight: 1.6 }}>
            In India&apos;s dry-fruit market, buyers often face mixed grades, oil-polished kernels,
            hidden pouch weights, and anonymous online sellers. Dry Fruit Farm is backed by 6 real
            brick-and-mortar retail stores across Jaipur and Jodhpur and a dedicated central
            warehouse where every single batch is weighed, FEFO expiry-scanned, nitrogen-flushed,
            and billed with full GST compliance before dispatch.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", fontSize: "0.78rem", color: dffColors.ivory }}>
            <span style={{ padding: "4px 10px", borderRadius: "999px", border: `1px solid ${dffColors.brandGold}` }}>
              6 Physical Stores in Rajasthan
            </span>
            <span style={{ padding: "4px 10px", borderRadius: "999px", border: `1px solid ${dffColors.brandGold}` }}>
              100% Single-Grade Unbleached Kernels
            </span>
            <span style={{ padding: "4px 10px", borderRadius: "999px", border: `1px solid ${dffColors.brandGold}` }}>
              48-Hour Hassle-Free Seal Replacement
            </span>
            <span style={{ padding: "4px 10px", borderRadius: "999px", border: `1px solid ${dffColors.brandGold}` }}>
              Support: Mon–Sat, 10 AM – 7 PM IST
            </span>
          </div>
        </section>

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
              <li><strong>48-Hr Seal &amp; Quality Replacement:</strong> Full or partial refunds/replacements for damaged or wrong packs are reconciled against immutable GST invoices via bounded GST credit notes.</li>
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

        <h2 style={{ margin: "0 0 6px", fontSize: "1.25rem", display: "flex", alignItems: "center", gap: "8px" }}>
          <FileCheck2 size={20} color={dffColors.brandNavy} /> Central Warehouse &amp; 6 Retail Locations
        </h2>
        <p style={{ margin: "0 0 14px", fontSize: "0.8125rem", color: dffColors.mutedText }}>
          Exact street addresses, Google Maps pins, and store desk numbers are published directly from verified Chirasvi Retail branch records before public store launch.
        </p>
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
              <div style={{ fontSize: "0.8125rem", color: dffColors.deepNavy, marginTop: "6px", fontWeight: 600 }}>
                {loc.city}
              </div>
              <div style={{ fontSize: "0.75rem", color: dffColors.sage, marginTop: "3px", fontWeight: 600 }}>
                Hours: {loc.hours}
              </div>
              <div style={{ fontSize: "0.8125rem", color: dffColors.mutedText, marginTop: "4px" }}>
                {loc.role}
              </div>
            </div>
          ))}
        </div>
      </main>
    </StorefrontShell>
  );
}
