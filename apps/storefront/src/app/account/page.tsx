"use client";

import { useState } from "react";
import { Award, Bell, Shield } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { StorefrontShell } from "@/components/StorefrontShell";

export default function AccountPage() {
  const [marketingOptIn, setMarketingOptIn] = useState(false);

  return (
    <StorefrontShell>
      <main style={{ maxWidth: "960px", margin: "0 auto", padding: "24px 20px" }}>
        <h1 style={{ margin: "0 0 8px", fontSize: "1.625rem" }}>My Account &amp; Privacy</h1>
        <p style={{ margin: "0 0 24px", fontSize: "0.875rem", color: dffColors.mutedText }}>
          Passwordless mobile/email OTP sign-in, order history, GST invoices, loyalty ledger, and
          explicit consent controls (V1.3 Section 11).
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "16px" }}>
          <section style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, marginBottom: "8px" }}>
              <Shield size={18} color={dffColors.brandNavy} /> Verified OTP Identity
            </div>
            <p style={{ margin: 0, fontSize: "0.875rem", color: dffColors.mutedText }}>
              3-minute single-use OTP via MSG91 or Email. New mobile/email linking requires
              verifying both identities — zero unverified account merges.
            </p>
          </section>

          <section style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, marginBottom: "8px" }}>
              <Award size={18} color={dffColors.brandGold} /> Loyalty Points Ledger
            </div>
            <p style={{ margin: 0, fontSize: "0.875rem", color: dffColors.mutedText }}>
              Append-only earn, redeem, and return-reversal history linked to verified orders.
            </p>
          </section>

          <section style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, marginBottom: "8px" }}>
              <Bell size={18} color={dffColors.sage} /> Communication Consent
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "0.875rem", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={marketingOptIn}
                onChange={(e) => setMarketingOptIn(e.target.checked)}
              />
              Opt in to promotional WhatsApp / Email offers (never prechecked)
            </label>
          </section>
        </div>
      </main>
    </StorefrontShell>
  );
}
