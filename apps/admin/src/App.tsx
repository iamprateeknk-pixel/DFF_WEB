import { useEffect, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  Boxes,
  CreditCard,
  LayoutTemplate,
  Search,
  Settings,
  Tag,
  Truck,
  Users,
  X,
} from "lucide-react";
import { dffColors, dffTypography } from "@dff/design-tokens";
import { CourierPolicyWorkspace } from "./components/CourierPolicyWorkspace";
import { CouponStudioWorkspace } from "./components/CouponStudioWorkspace";
import { WarehouseScanWorkspace } from "./components/WarehouseScanWorkspace";
import {
  CatalogueWorkspace,
  CustomersSupportWorkspace,
  FinanceWorkspace,
  IntegrationSettingsWorkspace,
  WebsiteStudioWorkspace,
} from "./components/OperationsWorkspaces";
import { filterAdminCommands } from "./lib/admin-search";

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
  { id: "shipping", label: "Fulfillment, QC & Couriers", icon: Truck },
  { id: "marketing", label: "Coupon & Campaign Studio", icon: Tag },
  { id: "catalogue", label: "Catalogue & Inventory", icon: Boxes },
  { id: "customers", label: "Customers & Support", icon: Users },
  { id: "finance", label: "Payments & Finance", icon: CreditCard },
  { id: "studio", label: "Website Studio (CMS)", icon: LayoutTemplate },
  { id: "settings", label: "Integration & Settings", icon: Settings },
];

export function AdminApp() {
  const [active, setActive] = useState<WorkspaceId>("dashboard");
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((open) => !open);
      } else if (e.key === "Escape") {
        setCmdOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const cmdMatches = filterAdminCommands(cmdQuery);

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
          padding: "12px 24px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "16px",
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <strong>DFFCommerce OS</strong>
          <span style={{ color: dffColors.brandGold, fontSize: "0.8125rem" }}>
            Internal Admin • Single-Company Staff Realm
          </span>
        </div>
        <button
          type="button"
          onClick={() => setCmdOpen(true)}
          aria-label="Open global command search"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            minHeight: "36px",
            padding: "4px 12px",
            borderRadius: "6px",
            border: `1px solid ${dffColors.brandGold}`,
            backgroundColor: dffColors.deepNavy,
            color: dffColors.champagne,
            fontSize: "0.8125rem",
            cursor: "pointer",
          }}
        >
          <Search size={14} />
          <span>Search workspaces &amp; SKUs...</span>
          <kbd style={{ fontSize: "0.75rem", opacity: 0.85 }}>Ctrl+K</kbd>
        </button>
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

          {active === "shipping" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
              <WarehouseScanWorkspace />
              <CourierPolicyWorkspace />
            </div>
          )}
          {active === "marketing" && <CouponStudioWorkspace />}
          {active === "catalogue" && <CatalogueWorkspace />}
          {active === "customers" && <CustomersSupportWorkspace />}
          {active === "finance" && <FinanceWorkspace />}
          {active === "studio" && <WebsiteStudioWorkspace />}
          {active === "settings" && <IntegrationSettingsWorkspace />}
        </main>
      </div>

      {/* Global Search Modal (Ctrl+K — V1.3 Section 12) */}
      {cmdOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Global Admin Search"
          onClick={() => setCmdOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 60,
            backgroundColor: "rgba(2, 5, 21, 0.55)",
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-start",
            paddingTop: "80px",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "560px",
              backgroundColor: dffColors.white,
              borderRadius: "8px",
              border: `1px solid ${dffColors.border}`,
              overflow: "hidden",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "12px 14px", borderBottom: `1px solid ${dffColors.border}` }}>
              <Search size={16} color={dffColors.mutedText} />
              <input
                autoFocus
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Jump to workspace, SKU, courier policy, or credit note..."
                style={{ flex: 1, border: "none", outline: "none", fontSize: "0.9375rem" }}
              />
              <button
                type="button"
                onClick={() => setCmdOpen(false)}
                aria-label="Close search"
                style={{ border: "none", background: "transparent", cursor: "pointer" }}
              >
                <X size={16} />
              </button>
            </div>
            <div style={{ maxHeight: "320px", overflowY: "auto", padding: "8px" }}>
              {cmdMatches.length === 0 ? (
                <div style={{ padding: "16px", fontSize: "0.875rem", color: dffColors.mutedText }}>
                  No matching commands or SKUs.
                </div>
              ) : (
                cmdMatches.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActive(item.workspace);
                      setCmdOpen(false);
                      setCmdQuery("");
                    }}
                    style={{
                      width: "100%",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "10px 12px",
                      borderRadius: "6px",
                      border: "none",
                      backgroundColor: "transparent",
                      textAlign: "left",
                      cursor: "pointer",
                      fontSize: "0.875rem",
                    }}
                  >
                    <span style={{ fontWeight: 500 }}>{item.label}</span>
                    <span style={{ fontSize: "0.75rem", color: dffColors.mutedText }}>
                      {item.category}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
