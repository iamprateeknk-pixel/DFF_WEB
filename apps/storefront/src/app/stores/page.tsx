"use client";

import { MapPin, ShieldCheck } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { StorefrontShell } from "@/components/StorefrontShell";

const LOCATIONS = [
  { name: "Central Fulfillment Warehouse", city: "Jaipur, Rajasthan", role: "Primary online packing, QC & dispatch hub" },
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
          and verified physical locations (V1.3 Section 02 &amp; D10).
        </p>

        <section
          style={{
            backgroundColor: dffColors.white,
            border: `1px solid ${dffColors.border}`,
            borderRadius: "8px",
            padding: "20px",
            marginBottom: "24px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
            <ShieldCheck size={20} color={dffColors.sage} />
            <h2 style={{ margin: 0, fontSize: "1.125rem" }}>Legal &amp; Food Safety Disclosures</h2>
          </div>
          <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.875rem", color: dffColors.deepNavy, display: "flex", flexDirection: "column", gap: "6px" }}>
            <li><strong>Legal Entity:</strong> Chirasvi Retail Private Limited (Brand: Dry Fruit Farm)</li>
            <li><strong>Customer Support Hours:</strong> Monday – Saturday, 10:00 AM – 7:00 PM IST</li>
            <li><strong>Food Safety:</strong> FSSAI details and batch-level verification dates published per SKU; returned food packs are quarantined and never auto-restocked.</li>
            <li><strong>Reviews Policy:</strong> Purchase-linked reviews only; zero fabricated counts or claims.</li>
          </ul>
        </section>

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
