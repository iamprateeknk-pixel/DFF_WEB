import { useState } from "react";
import {
  AlertCircle,
  BarChart3,
  Boxes,
  CreditCard,
  LayoutTemplate,
  Settings,
  Tag,
  Truck,
  Users,
} from "lucide-react";
import { dffColors, dffTypography } from "@dff/design-tokens";
import { CourierPolicyWorkspace } from "./components/CourierPolicyWorkspace";
import { CouponStudioWorkspace } from "./components/CouponStudioWorkspace";

type WorkspaceId =
  | "dashboard"
  | "catalogue"
  | "shipping"
  | "customers"
  | "finance"
  | "marketing"
  | "studio"
  | "settings";

const NAV_ITEMS: Array<{ id: WorkspaceId; label: string; icon: typeof BarChart3 }> = [
  { id: "dashboard", label: "Dashboard & Exceptions", icon: BarChart3 },
  { id: "shipping", label: "Fulfillment & Courier Policy", icon: Truck },
  { id: "marketing", label: "Coupon & Campaign Studio", icon: Tag },
  { id: "catalogue", label: "Catalogue & Inventory", icon: Boxes },
  { id: "customers", label: "Customers & Support", icon: Users },
  { id: "finance", label: "Payments & Finance", icon: CreditCard },
  { id: "studio", label: "Website Studio (CMS)", icon: LayoutTemplate },
  { id: "settings", label: "Integration & Settings", icon: Settings },
];

export function AdminApp() {
  const [active, setActive] = useState<WorkspaceId>("dashboard");

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        backgroundColor: dffColors.ivory,
        color: dffColors.brandNavy,
        fontFamily: dffTypography.admin,
      }}
    >
      <header
        style={{
          backgroundColor: dffColors.brandNavy,
          color: dffColors.white,
          padding: "14px 24px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <strong>DFFCommerce OS</strong>
          <span style={{ color: dffColors.brandGold, fontSize: "0.8125rem" }}>
            Internal Admin • Single-Company Staff Realm
          </span>
        </div>
        <span style={{ fontSize: "0.8125rem", color: dffColors.champagne }}>
          Phase 1 Interactive Prototype
        </span>
      </header>

      <div style={{ flex: 1, display: "flex", flexWrap: "wrap" }}>
        {/* Task-Focused Sidebar */}
        <aside
          style={{
            width: "250px",
            flexShrink: 0,
            backgroundColor: dffColors.white,
            borderRight: `1px solid ${dffColors.border}`,
            padding: "16px 12px",
            display: "flex",
            flexDirection: "column",
            gap: "4px",
          }}
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActive(item.id)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  minHeight: "42px",
                  padding: "8px 12px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: isActive ? dffColors.brandNavy : "transparent",
                  color: isActive ? dffColors.white : dffColors.brandNavy,
                  fontWeight: isActive ? 600 : 500,
                  fontSize: "0.875rem",
                  textAlign: "left",
                  cursor: "pointer",
                }}
              >
                <Icon size={16} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Main Workspace Canvas */}
        <main style={{ flex: 1, minWidth: "300px", padding: "24px", maxWidth: "1200px" }}>
          {active === "dashboard" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
              <h1 style={{ margin: 0, fontSize: "1.375rem" }}>Operations Overview &amp; Exception Inbox</h1>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "14px" }}>
                {[
                  { label: "Verified Orders (Today)", value: "42", note: "Server-verified only" },
                  { label: "Pending QC / Packing", value: "11", note: "Central Jaipur Warehouse" },
                  { label: "Active Courier Services", value: "2 / 3", note: "1 disabled locally (T05)" },
                  { label: "Open Exceptions", value: "2", note: "Requires review, never forced" },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    style={{
                      backgroundColor: dffColors.white,
                      border: `1px solid ${dffColors.border}`,
                      borderRadius: "8px",
                      padding: "16px",
                    }}
                  >
                    <div style={{ fontSize: "0.8125rem", color: dffColors.mutedText }}>{kpi.label}</div>
                    <div style={{ fontSize: "1.5rem", fontWeight: 700, margin: "6px 0 2px" }}>{kpi.value}</div>
                    <div style={{ fontSize: "0.75rem", color: dffColors.sage }}>{kpi.note}</div>
                  </div>
                ))}
              </div>

              <section
                style={{
                  backgroundColor: dffColors.white,
                  border: `1px solid ${dffColors.border}`,
                  borderRadius: "8px",
                  padding: "20px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
                  <AlertCircle size={18} color="#D97706" />
                  <h2 style={{ margin: 0, fontSize: "1rem" }}>Exception Queue (Annex 08)</h2>
                </div>
                <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.875rem", display: "flex", flexDirection: "column", gap: "8px" }}>
                  <li>
                    <strong>EXC-104 (Payment Uncertain):</strong> Browser closed before callback on
                    attempt <code>att_8921</code> — queued for Razorpay capture lookup &amp; inbox replay.
                  </li>
                  <li>
                    <strong>EXC-105 (No Eligible Courier):</strong> PIN <code>302099</code> excluded
                    by local policy v3 — awaiting customer alternate address.
                  </li>
                </ul>
              </section>
            </div>
          )}

          {active === "shipping" && <CourierPolicyWorkspace />}
          {active === "marketing" && <CouponStudioWorkspace />}

          {active !== "dashboard" && active !== "shipping" && active !== "marketing" && (
            <div
              style={{
                backgroundColor: dffColors.white,
                border: `1px solid ${dffColors.border}`,
                borderRadius: "8px",
                padding: "24px",
              }}
            >
              <h1 style={{ margin: "0 0 8px", fontSize: "1.25rem" }}>
                {NAV_ITEMS.find((i) => i.id === active)?.label}
              </h1>
              <p style={{ margin: 0, fontSize: "0.875rem", color: dffColors.mutedText }}>
                Workspace scaffold ready. Full CRUD, RBAC enforcement, and Medusa v2 module bindings
                connect in Phases 2–6 according to the V1.3 implementation plan.
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
