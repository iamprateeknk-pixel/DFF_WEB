import { dffColors, dffTypography } from "@dff/design-tokens";

const WORKSPACES = [
  { name: "Dashboard & Sales", detail: "KPIs, orders, invoices, quotations, challans, exceptions" },
  { name: "Catalogue & Inventory", detail: "Products, variants, food disclosures, location/FEFO stock" },
  { name: "Fulfillment & Shipping", detail: "Pick, pack, QC, courier allow/deny policy, labels, NDR/RTO" },
  { name: "Customers & Support", detail: "CRM, consent ledger, masked support tickets, loyalty" },
  { name: "Payments & Finance", detail: "Razorpay transactions, COD remittance, refunds, reconciliation" },
  { name: "Marketing & Gifting", detail: "No-code coupon studio (with/without image), hampers, corporate" },
  { name: "Website Studio", detail: "Schema-validated blocks, mobile/desktop preview, approval & rollback" },
  { name: "Integration & Settings", detail: "Restricted technical settings, masked credentials, audit & replay" },
];

export function AdminApp() {
  return (
    <div
      style={{
        minHeight: "100vh",
        backgroundColor: dffColors.ivory,
        color: dffColors.brandNavy,
        fontFamily: dffTypography.admin,
      }}
    >
      <header
        style={{
          backgroundColor: dffColors.brandNavy,
          color: dffColors.white,
          padding: "16px 24px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <div>
          <strong>DFFCommerce OS</strong>
          <span style={{ color: dffColors.brandGold, marginLeft: "12px", fontSize: "0.875rem" }}>
            Internal Admin (Single-Company • Staff Realm)
          </span>
        </div>
        <span style={{ fontSize: "0.875rem", color: dffColors.champagne }}>Phase 0 Foundation</span>
      </header>

      <main style={{ maxWidth: "1280px", margin: "32px auto", padding: "0 24px" }}>
        <h1 style={{ marginTop: 0, fontSize: "1.5rem" }}>Task-Focused Workspaces</h1>
        <p style={{ color: dffColors.mutedText, marginBottom: "24px" }}>
          One internal admin panel for Chirasvi Retail Pvt. Ltd. / Dry Fruit Farm — including
          warehouse operations and restricted technical settings.
        </p>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
            gap: "16px",
          }}
        >
          {WORKSPACES.map((ws) => (
            <section
              key={ws.name}
              style={{
                backgroundColor: dffColors.white,
                border: `1px solid ${dffColors.border}`,
                borderRadius: "8px",
                padding: "20px",
              }}
            >
              <h2 style={{ margin: "0 0 8px", fontSize: "1rem" }}>{ws.name}</h2>
              <p style={{ margin: 0, fontSize: "0.875rem", color: dffColors.mutedText }}>
                {ws.detail}
              </p>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
