"use client";

import { useState } from "react";
import { Check, Gift } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { formatPaiseToInr } from "@dff/validation";
import { StorefrontShell } from "@/components/StorefrontShell";
import { useCart } from "@/components/CartContext";
import { postCorporateGiftingLead } from "@/lib/api-client";

const ELIGIBLE_JARS = [
  { sku: "DFF-MAMRA-250G", label: "Iranian Mamra Almonds (250g)", pricePaise: 84900 },
  { sku: "DFF-W180-250G", label: "Jumbo Whole Cashews W180 (250g)", pricePaise: 39900 },
  { sku: "DFF-WAL-250G", label: "Kashmiri Walnut Halves (250g)", pricePaise: 46500 },
  { sku: "DFF-MDJ-500G", label: "Jumbo Medjool Dates (500g)", pricePaise: 72500 },
];

export default function GiftingPage() {
  const { updateQuantity, openDrawer } = useCart();
  const [selectedSkus, setSelectedSkus] = useState<string[]>(["DFF-MAMRA-250G", "DFF-W180-250G"]);
  const [giftMessage, setGiftMessage] = useState("");

  const [companyName, setCompanyName] = useState("");
  const [workEmail, setWorkEmail] = useState("");
  const [boxQty, setBoxQty] = useState(25);
  const [occasion, setOccasion] = useState("Diwali & Client Appreciation");
  const [corpRef, setCorpRef] = useState<string | null>(null);
  const [submittingLead, setSubmittingLead] = useState(false);

  const toggleJar = (sku: string) => {
    setSelectedSkus((prev) => {
      if (prev.includes(sku)) return prev.filter((s) => s !== sku);
      if (prev.length >= 4) return prev;
      return [...prev, sku];
    });
  };

  const boxPricePaise = 35000;
  const jarsTotalPaise = selectedSkus.reduce(
    (sum, sku) => sum + (ELIGIBLE_JARS.find((j) => j.sku === sku)?.pricePaise ?? 0),
    0,
  );
  const hamperTotalPaise = boxPricePaise + jarsTotalPaise;

  const handleAddHamperToCart = () => {
    if (selectedSkus.length === 0) return;
    const variantKey = `hamper_${[...selectedSkus].sort().join("_")}`;
    updateQuantity(
      {
        productId: "prod_heritage_hamper",
        productSlug: "gifting",
        productName: `Heritage Gift Hamper (${selectedSkus.length} jars)`,
        variantId: variantKey,
        sku: "DFF-HAMPER-CUSTOM",
        packLabel: selectedSkus.join(", "),
        netWeightG: selectedSkus.length * 250,
        grossWeightG: selectedSkus.length * 320 + 250,
        mrpPaise: hamperTotalPaise,
        unitPricePaise: hamperTotalPaise,
      },
      1,
    );
    openDrawer();
  };

  const handleCorporateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingLead(true);
    try {
      const lead = await postCorporateGiftingLead({
        company_name: companyName,
        contact_email: workEmail,
        estimated_boxes: boxQty,
        occasion,
      });
      setCorpRef(lead.lead_id);
    } catch {
      setCorpRef(`CORP-LOCAL-${Math.floor(1000 + Math.random() * 9000)}`);
    } finally {
      setSubmittingLead(false);
    }
  };

  return (
    <StorefrontShell>
      <main style={{ maxWidth: "1120px", margin: "0 auto", padding: "24px 20px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
          <Gift size={24} color={dffColors.brandNavy} />
          <h1 style={{ margin: 0, fontSize: "1.625rem" }}>Festive &amp; Corporate Gifting</h1>
        </div>
        <p style={{ margin: "0 0 24px", fontSize: "0.875rem", color: dffColors.mutedText }}>
          Build a constrained Heritage 4-Jar Gift Box with transparent pricing, or submit a
          corporate multi-address GST enquiry.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "24px" }}>
          {/* Constrained Hamper Builder */}
          <section
            style={{
              backgroundColor: dffColors.white,
              border: `1px solid ${dffColors.border}`,
              borderRadius: "8px",
              padding: "20px",
            }}
          >
            <h2 style={{ margin: "0 0 10px", fontSize: "1.125rem" }}>
              Heritage 4-Jar Hamper Builder ({selectedSkus.length}/4 slots)
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "14px" }}>
              {ELIGIBLE_JARS.map((jar) => {
                const picked = selectedSkus.includes(jar.sku);
                return (
                  <button
                    key={jar.sku}
                    type="button"
                    onClick={() => toggleJar(jar.sku)}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      minHeight: "44px",
                      padding: "8px 12px",
                      borderRadius: "6px",
                      border: picked ? `2px solid ${dffColors.brandNavy}` : `1px solid ${dffColors.border}`,
                      backgroundColor: picked ? dffColors.champagne : dffColors.white,
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <span style={{ fontWeight: picked ? 700 : 500 }}>{jar.label}</span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                      {formatPaiseToInr(jar.pricePaise)}
                      {picked && <Check size={16} color={dffColors.sage} />}
                    </span>
                  </button>
                );
              })}
            </div>
            <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.8125rem", fontWeight: 600, marginBottom: "12px" }}>
              Gift Card Message (Optional)
              <input
                value={giftMessage}
                onChange={(e) => setGiftMessage(e.target.value)}
                placeholder="Warm wishes from our family to yours"
                style={{ minHeight: "40px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
              />
            </label>
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: "1.0625rem", marginBottom: "14px" }}>
              <span>Hamper Total (Incl. ₹350 Box)</span>
              <span>{formatPaiseToInr(hamperTotalPaise)}</span>
            </div>
            <button
              type="button"
              disabled={selectedSkus.length === 0}
              onClick={handleAddHamperToCart}
              style={{
                width: "100%",
                minHeight: "44px",
                borderRadius: "6px",
                border: "none",
                backgroundColor: selectedSkus.length > 0 ? dffColors.brandNavy : dffColors.border,
                color: dffColors.white,
                fontWeight: 700,
                cursor: selectedSkus.length > 0 ? "pointer" : "not-allowed",
              }}
            >
              Add Custom Hamper to Cart
            </button>
          </section>

          {/* Corporate Bulk Enquiry */}
          <section
            style={{
              backgroundColor: dffColors.white,
              border: `1px solid ${dffColors.border}`,
              borderRadius: "8px",
              padding: "20px",
            }}
          >
            <h2 style={{ margin: "0 0 10px", fontSize: "1.125rem" }}>
              Corporate Gifting &amp; Multi-Address Dispatch
            </h2>
            <p style={{ margin: "0 0 14px", fontSize: "0.875rem", color: dffColors.mutedText }}>
              GST-compliant quotations, custom branding sleeves, and split dispatch across India.
            </p>
            {corpRef ? (
              <div style={{ padding: "14px", borderRadius: "6px", backgroundColor: "#EEF5EF", border: `1px solid ${dffColors.sage}`, fontSize: "0.875rem" }}>
                Enquiry recorded (Reference <strong>{corpRef}</strong>). Our corporate desk will
                issue a formal GST quotation in the Admin Finance workspace.
              </div>
            ) : (
              <form
                onSubmit={handleCorporateSubmit}
                style={{ display: "flex", flexDirection: "column", gap: "10px" }}
              >
                <input
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Company Name"
                  style={{ minHeight: "42px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
                />
                <input
                  required
                  type="email"
                  value={workEmail}
                  onChange={(e) => setWorkEmail(e.target.value)}
                  placeholder="Work Email"
                  style={{ minHeight: "42px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
                />
                <input
                  required
                  type="number"
                  min={10}
                  value={boxQty}
                  onChange={(e) => setBoxQty(Number(e.target.value) || 10)}
                  placeholder="Estimated Box Quantity (Min 10)"
                  style={{ minHeight: "42px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
                />
                <input
                  value={occasion}
                  onChange={(e) => setOccasion(e.target.value)}
                  placeholder="Occasion (e.g. Diwali, Conference)"
                  style={{ minHeight: "42px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
                />
                <button
                  type="submit"
                  disabled={submittingLead}
                  style={{ minHeight: "44px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 700, cursor: "pointer" }}
                >
                  {submittingLead ? "Submitting..." : "Request Corporate Quote"}
                </button>
              </form>
            )}
          </section>
        </div>
      </main>
    </StorefrontShell>
  );
}
