import { useState } from "react";
import { CheckCircle2, FileText, KeyRound, LayoutTemplate, RotateCcw, Shield, Ticket } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { formatPaiseToInr } from "@dff/validation";

export function CatalogueWorkspace() {
  const [skus, setSkus] = useState([
    { sku: "DFF-MAMRA-500G", name: "Iranian Mamra Almonds (500g)", netG: 500, grossG: 560, pricePaise: 162500, stock: 18, status: "published" as "published" | "archived" },
    { sku: "DFF-W180-500G", name: "Jumbo Whole Cashews W180 (500g)", netG: 500, grossG: 555, pricePaise: 76900, stock: 31, status: "published" as "published" | "archived" },
    { sku: "DFF-WAL-500G", name: "Kashmiri Walnut Halves (500g)", netG: 500, grossG: 560, pricePaise: 89900, stock: 14, status: "published" as "published" | "archived" },
  ]);

  const toggleArchive = (sku: string) => {
    setSkus((prev) =>
      prev.map((item) =>
        item.sku === sku
          ? { ...item, status: item.status === "published" ? "archived" : "published" }
          : item,
      ),
    );
  };

  const [csvText, setCsvText] = useState(
    "sku,name,net_g,gross_g,price_paise\nDFF-PISTA-250G,Roasted Pistachios,250,295,44900",
  );
  const [csvReport, setCsvReport] = useState<string | null>(null);

  const runDryRun = () => {
    const lines = csvText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      setCsvReport("Dry-run failed: CSV requires a header and at least one data row.");
      return;
    }
    const errors: string[] = [];
    let valid = 0;
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i]!.split(",").map((c) => c.trim());
      const [sku, , netStr, grossStr, priceStr] = cols;
      const net = Number(netStr);
      const gross = Number(grossStr);
      const price = Number(priceStr);
      if (!sku) errors.push(`Row ${i + 1}: missing SKU`);
      else if (gross < net || net <= 0) errors.push(`Row ${i + 1} (${sku}): gross weight must be >= net weight`);
      else if (!Number.isInteger(price) || price < 0) errors.push(`Row ${i + 1} (${sku}): price must be integer paise`);
      else valid += 1;
    }
    setCsvReport(
      errors.length === 0
        ? `Dry-run passed: ${valid} valid SKU row(s) ready for draft import.`
        : `Dry-run found ${errors.length} error(s): ${errors.join("; ")}`,
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
        <h2 style={{ margin: "0 0 6px", fontSize: "1.125rem" }}>Catalogue &amp; Inventory (Archive-Safe)</h2>
        <p style={{ margin: "0 0 16px", fontSize: "0.875rem", color: dffColors.mutedText }}>
          Net weight and gross shipping weight remain distinct. Referenced SKUs are archived rather than deleted (V1.3 Sec 05).
        </p>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
          <thead>
            <tr style={{ borderBottom: `1px solid ${dffColors.border}`, textAlign: "left" }}>
              <th style={{ padding: "8px" }}>SKU</th>
              <th style={{ padding: "8px" }}>Product</th>
              <th style={{ padding: "8px" }}>Net / Gross</th>
              <th style={{ padding: "8px" }}>Price (Paise-Backed)</th>
              <th style={{ padding: "8px" }}>ATP Stock</th>
              <th style={{ padding: "8px" }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {skus.map((s) => (
              <tr key={s.sku} style={{ borderBottom: `1px solid ${dffColors.border}` }}>
                <td style={{ padding: "10px 8px" }}><code>{s.sku}</code></td>
                <td style={{ padding: "10px 8px", fontWeight: 600 }}>{s.name}</td>
                <td style={{ padding: "10px 8px" }}>{s.netG}g / {s.grossG}g</td>
                <td style={{ padding: "10px 8px" }}>{formatPaiseToInr(s.pricePaise)}</td>
                <td style={{ padding: "10px 8px" }}>{s.stock}</td>
                <td style={{ padding: "10px 8px" }}>
                  <button
                    type="button"
                    onClick={() => toggleArchive(s.sku)}
                    style={{
                      minHeight: "32px",
                      padding: "4px 10px",
                      borderRadius: "6px",
                      border: "none",
                      backgroundColor: s.status === "published" ? dffColors.sage : dffColors.mutedText,
                      color: dffColors.white,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {s.status}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Bulk CSV Dry-Run Validator */}
      <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
        <h3 style={{ margin: "0 0 8px", fontSize: "1rem" }}>Bulk CSV Import Dry-Run Validator</h3>
        <textarea
          rows={3}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontFamily: "monospace", fontSize: "0.8125rem", marginBottom: "10px" }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={runDryRun}
            style={{ minHeight: "38px", padding: "0 14px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}
          >
            Run Dry-Run Validation
          </button>
          {csvReport && <span style={{ fontSize: "0.8125rem", color: dffColors.deepNavy }}>{csvReport}</span>}
        </div>
      </div>
    </div>
  );
}

export function WebsiteStudioWorkspace() {
  const [versions, setVersions] = useState([
    { version: 1, title: "Harvest 2026 — Fresh Graded Dry Fruits", status: "published" },
  ]);
  const [publishedVersion, setPublishedVersion] = useState(1);
  const [draftTitle, setDraftTitle] = useState("Festive Gifting — Heritage Hampers");
  const [error, setError] = useState<string | null>(null);

  const saveAndPublish = () => {
    if (/<\s*script\b|javascript:/i.test(draftTitle)) {
      setError("Rejected: raw scripts or javascript: URLs are forbidden in Website Studio (T11).");
      return;
    }
    setError(null);
    const nextVersion = versions.length + 1;
    setVersions((prev) => [...prev, { version: nextVersion, title: draftTitle, status: "published" }]);
    setPublishedVersion(nextVersion);
  };

  return (
    <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px", display: "flex", flexDirection: "column", gap: "16px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <LayoutTemplate size={18} color={dffColors.brandNavy} />
        <h2 style={{ margin: 0, fontSize: "1.125rem" }}>Website Studio — Atomic Publish &amp; Rollback (T11)</h2>
      </div>
      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
        <input
          value={draftTitle}
          onChange={(e) => setDraftTitle(e.target.value)}
          style={{ flex: 1, minWidth: "260px", minHeight: "40px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
        />
        <button
          type="button"
          onClick={saveAndPublish}
          style={{ minHeight: "40px", padding: "0 16px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}
        >
          Approve &amp; Publish New Version
        </button>
      </div>
      {error && <div style={{ color: "#B91C1C", fontSize: "0.875rem" }}>{error}</div>}
      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        {versions.map((v) => (
          <div key={v.version} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px", borderRadius: "6px", backgroundColor: v.version === publishedVersion ? "#EEF5EF" : dffColors.ivory, border: `1px solid ${dffColors.border}` }}>
            <div>
              <strong>v{v.version}</strong> — {v.title}
              {v.version === publishedVersion && (
                <span style={{ marginLeft: "8px", fontSize: "0.75rem", color: dffColors.sage, fontWeight: 700 }}>LIVE POINTER</span>
              )}
            </div>
            {v.version !== publishedVersion && (
              <button
                type="button"
                onClick={() => setPublishedVersion(v.version)}
                style={{ display: "inline-flex", alignItems: "center", gap: "6px", minHeight: "34px", padding: "4px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, backgroundColor: dffColors.white, cursor: "pointer" }}
              >
                <RotateCcw size={14} /> Rollback to v{v.version}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function FinanceWorkspace() {
  const [creditIssuedPaise, setCreditIssuedPaise] = useState(0);
  const invoiceTotalPaise = 162500;

  return (
    <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
        <FileText size={18} color={dffColors.brandNavy} />
        <h2 style={{ margin: 0, fontSize: "1.125rem" }}>Payments, Immutable GST Invoices &amp; Credit Notes (T13)</h2>
      </div>
      <p style={{ margin: "0 0 14px", fontSize: "0.875rem", color: dffColors.mutedText }}>
        Issued GST invoices are immutable; adjustments occur strictly through bounded credit notes.
      </p>
      <div style={{ padding: "14px", borderRadius: "6px", backgroundColor: dffColors.ivory, border: `1px solid ${dffColors.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <strong>DFF/FY26-27/INV/00001</strong> (Immutable Snapshot • Intra-State RJ CGST/SGST)
          <div style={{ fontSize: "0.8125rem", color: dffColors.mutedText }}>
            Invoiced: {formatPaiseToInr(invoiceTotalPaise)} • Credit Notes: {formatPaiseToInr(creditIssuedPaise)} • Net Receivable: {formatPaiseToInr(invoiceTotalPaise - creditIssuedPaise)}
          </div>
        </div>
        <button
          type="button"
          disabled={creditIssuedPaise + 25000 > invoiceTotalPaise}
          onClick={() => setCreditIssuedPaise((prev) => prev + 25000)}
          style={{ minHeight: "38px", padding: "0 14px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}
        >
          Issue ₹250 Credit Note
        </button>
      </div>
    </div>
  );
}

export function CustomersSupportWorkspace() {
  const [tickets, setTickets] = useState([
    { id: "TKT-301", order: "ORD-2026-412", customer: "Aarav S. (98******45)", issue: "Delay on Jaipur -> Jodhpur parcel", status: "open" as "open" | "resolved" },
  ]);

  return (
    <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
        <Ticket size={18} color={dffColors.brandNavy} />
        <h2 style={{ margin: 0, fontSize: "1.125rem" }}>Customers &amp; Masked Support Tickets</h2>
      </div>
      <p style={{ margin: "0 0 14px", fontSize: "0.875rem", color: dffColors.mutedText }}>
        Support staff see masked customer PII and order-linked SLA tickets (V1.3 Sec 11 &amp; 19).
      </p>
      {tickets.map((t) => (
        <div key={t.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px", borderRadius: "6px", backgroundColor: dffColors.ivory, border: `1px solid ${dffColors.border}` }}>
          <div>
            <strong>{t.id}</strong> ({t.order}) — {t.customer}
            <div style={{ fontSize: "0.8125rem", color: dffColors.mutedText }}>{t.issue}</div>
          </div>
          <button
            type="button"
            onClick={() => setTickets((prev) => prev.map((x) => (x.id === t.id ? { ...x, status: x.status === "open" ? "resolved" : "open" } : x)))}
            style={{ minHeight: "34px", padding: "4px 12px", borderRadius: "6px", border: "none", backgroundColor: t.status === "resolved" ? dffColors.sage : dffColors.brandNavy, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}
          >
            {t.status === "resolved" ? "Resolved" : "Mark Resolved"}
          </button>
        </div>
      ))}
    </div>
  );
}

export function IntegrationSettingsWorkspace() {
  const providers = [
    { name: "Razorpay", mode: "Sandbox / Test", maskedKey: "rzp_test_••••••••••••", status: "Healthy" },
    { name: "Shiprocket", mode: "Sandbox / Local Policy Enforced", maskedKey: "sr_tok_••••••••••••", status: "Healthy" },
    { name: "MSG91 (OTP)", mode: "DLT Template Ready", maskedKey: "msg91_••••••••••••", status: "Healthy" },
    { name: "AiSensy (WhatsApp)", mode: "Approved Templates Only", maskedKey: "ais_••••••••••••", status: "Healthy" },
    { name: "Logic ERP / Invexa", mode: "Staleness Guard (30m)", maskedKey: "Awaiting ERP sandbox credentials", status: "Standby" },
  ];

  return (
    <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
        <KeyRound size={18} color={dffColors.brandNavy} />
        <h2 style={{ margin: 0, fontSize: "1.125rem" }}>Restricted Technical Settings (MFA Required)</h2>
      </div>
      <p style={{ margin: "0 0 14px", fontSize: "0.875rem", color: dffColors.mutedText }}>
        Accessible only to <code>technical_maintainer</code> with verified MFA; credentials are always masked and never exposed to storefront clients.
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        {providers.map((p) => (
          <div key={p.name} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px", borderRadius: "6px", backgroundColor: dffColors.ivory, border: `1px solid ${dffColors.border}`, fontSize: "0.875rem" }}>
            <div>
              <strong>{p.name}</strong> • <span style={{ color: dffColors.mutedText }}>{p.mode}</span>
              <div style={{ fontSize: "0.75rem", color: dffColors.mutedText }}><code>{p.maskedKey}</code></div>
            </div>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", color: dffColors.sage, fontWeight: 600 }}>
              {p.status === "Healthy" ? <CheckCircle2 size={15} /> : <Shield size={15} />}
              {p.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
