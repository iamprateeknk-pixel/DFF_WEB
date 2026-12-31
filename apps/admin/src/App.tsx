import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  Boxes,
  CreditCard,
  LayoutTemplate,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Store,
  Tag,
  Truck,
  Users,
  X,
} from "lucide-react";
import type { StaffRole } from "@dff/auth";
import { dffColors, dffTypography } from "@dff/design-tokens";
import { formatPaiseToInr } from "@dff/validation";
import { CourierPolicyWorkspace } from "./components/CourierPolicyWorkspace";
import { CouponStudioWorkspace } from "./components/CouponStudioWorkspace";
import { MarketplaceHubWorkspace } from "./components/MarketplaceHubWorkspace";
import { WarehouseScanWorkspace } from "./components/WarehouseScanWorkspace";
import {
  CatalogueWorkspace,
  CustomersSupportWorkspace,
  FinanceWorkspace,
  IntegrationSettingsWorkspace,
  WebsiteStudioWorkspace,
} from "./components/OperationsWorkspaces";
import { filterAdminCommands } from "./lib/admin-search";
import {
  DEFAULT_ADMIN_SESSION,
  adminFetch,
  type AdminStaffSession,
} from "./lib/admin-api";

type WorkspaceId =
  | "dashboard"
  | "marketplaces"
  | "catalogue"
  | "shipping"
  | "customers"
  | "finance"
  | "marketing"
  | "studio"
  | "settings";

const NAV_ITEMS: Array<{ id: WorkspaceId; label: string; icon: typeof BarChart3 }> = [
  { id: "dashboard", label: "Dashboard & Exceptions", icon: BarChart3 },
  { id: "marketplaces", label: "Marketplaces & Q-Com", icon: Store },
  { id: "shipping", label: "Fulfillment, QC & Couriers", icon: Truck },
  { id: "marketing", label: "Coupon & Campaign Studio", icon: Tag },
  { id: "catalogue", label: "Catalogue & Inventory", icon: Boxes },
  { id: "customers", label: "Customers & Support", icon: Users },
  { id: "finance", label: "Payments & Finance", icon: CreditCard },
  { id: "studio", label: "Website Studio (CMS)", icon: LayoutTemplate },
  { id: "settings", label: "Integration & Settings", icon: Settings },
];

const ALL_STAFF_ROLES: StaffRole[] = [
  "owner",
  "manager",
  "catalogue_staff",
  "marketing_staff",
  "accountant",
  "warehouse_staff",
  "dispatch_staff",
  "store_manager",
  "support_staff",
  "technical_maintainer",
];

interface OverviewResponse {
  kpis: {
    verified_orders_count: number;
    net_sales_paise: number;
    pending_fulfillment_count: number;
    active_couriers: number;
    total_couriers: number;
    open_exceptions_count: number;
  };
  orders: Array<{
    order_id: string;
    payment_method: string;
    payment_status: string;
    amount_paise: number;
    created_at: string;
  }>;
  exceptions: Array<{
    id: string;
    type: string;
    attempt_id: string;
    details: string;
  }>;
}

interface ProfitSummaryDto {
  orders_analyzed: number;
  total_net_revenue_excl_tax_paise: number;
  total_variable_cost_paise: number;
  total_contribution_margin_paise: number;
  average_margin_bps: number;
  orders: Array<{
    order_id: string;
    net_revenue_excl_tax_paise: number;
    total_variable_cost_paise: number;
    contribution_margin_paise: number;
    contribution_margin_bps: number;
  }>;
}

interface AbandonedCartDto {
  cart_id: string;
  customer_id: string;
  subtotal_paise: number;
  marketing_consented: boolean;
  reminder_sent: boolean;
  recovered_order_id?: string | null;
}

export function AdminApp() {
  const [active, setActive] = useState<WorkspaceId>("dashboard");
  const [session, setSession] = useState<AdminStaffSession>(DEFAULT_ADMIN_SESSION);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [profitSummary, setProfitSummary] = useState<ProfitSummaryDto | null>(null);
  const [abandonedCarts, setAbandonedCarts] = useState<AbandonedCartDto[]>([]);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const [overviewStatus, setOverviewStatus] = useState<string | null>(null);

  const refreshOverview = useCallback(async () => {
    const [res, profitRes, cartRes] = await Promise.all([
      adminFetch<OverviewResponse>("/v1/admin/overview", session),
      adminFetch<ProfitSummaryDto>("/v1/admin/analytics/profit", session),
      adminFetch<{ abandoned_carts: AbandonedCartDto[] }>("/v1/admin/abandoned-carts", session),
    ]);
    if (res.ok) {
      setOverview(res.data);
      setOverviewStatus(null);
    } else if (res.status === 403) {
      setOverview(null);
      setOverviewStatus(`RBAC / MFA Denied (403): ${res.message}`);
    } else {
      setOverviewStatus(res.message);
    }
    if (profitRes.ok) {
      setProfitSummary(profitRes.data);
    }
    if (cartRes.ok && Array.isArray(cartRes.data.abandoned_carts)) {
      setAbandonedCarts(cartRes.data.abandoned_carts);
    }
  }, [session]);

  const handleDispatchAbandonedRecovery = async () => {
    setRecoveryNotice(null);
    const res = await adminFetch<{
      results: Array<{ cart_id: string; status: string }>;
    }>("/v1/admin/abandoned-carts/dispatch", session, {
      method: "POST",
      body: JSON.stringify({}),
    });
    if (res.ok) {
      const sentCount = res.data.results.filter((r) => r.status === "sent").length;
      const suppressedCount = res.data.results.filter((r) => r.status.startsWith("suppressed")).length;
      setRecoveryNotice(
        `Recovery batch complete: ${sentCount} sent to consented shoppers, ${suppressedCount} suppressed (consent/cap), ${res.data.results.length} evaluated.`,
      );
      void refreshOverview();
    } else {
      setRecoveryNotice(`Rejected (${res.status}): ${res.message}`);
    }
  };

  useEffect(() => {
    if (active === "dashboard") {
      void refreshOverview();
    }
  }, [active, refreshOverview]);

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
          gap: "14px",
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <strong>DFFCommerce OS</strong>
          <span style={{ color: dffColors.brandGold, fontSize: "0.8125rem" }}>
            Internal Admin • Single-Company Staff Realm
          </span>
        </div>

        {/* Staff Role & Phishing-Resistant MFA Control (V1.3 Sec 12 RBAC Gate) */}
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.75rem", color: dffColors.champagne }}>
            <ShieldCheck size={14} color={dffColors.brandGold} />
            Role:
            <select
              aria-label="Active Staff Role"
              value={session.role}
              onChange={(e) =>
                setSession((prev) => ({
                  ...prev,
                  role: e.target.value as StaffRole,
                  staffId: `staff_${e.target.value}`,
                }))
              }
              style={{
                minHeight: "32px",
                padding: "2px 8px",
                borderRadius: "6px",
                border: `1px solid ${dffColors.brandGold}`,
                backgroundColor: dffColors.deepNavy,
                color: dffColors.white,
                fontSize: "0.75rem",
              }}
            >
              {ALL_STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "0.75rem", color: dffColors.champagne, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={session.mfaVerified}
              onChange={(e) => setSession((prev) => ({ ...prev, mfaVerified: e.target.checked }))}
            />
            MFA Verified
          </label>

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
        </div>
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
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                <h1 style={{ margin: 0, fontSize: "1.375rem" }}>
                  Operations Overview &amp; Exception Inbox
                </h1>
                <button
                  type="button"
                  onClick={() => void refreshOverview()}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    minHeight: "36px",
                    padding: "0 12px",
                    borderRadius: "6px",
                    border: `1px solid ${dffColors.border}`,
                    backgroundColor: dffColors.white,
                    fontSize: "0.8125rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  <RefreshCw size={14} /> Refresh Live Metrics
                </button>
              </div>

              {overviewStatus && (
                <div
                  role="alert"
                  style={{
                    padding: "12px",
                    borderRadius: "6px",
                    backgroundColor: overviewStatus.includes("403") ? "#FEF2F2" : "#FFFBEB",
                    border: `1px solid ${overviewStatus.includes("403") ? "#DC2626" : "#D97706"}`,
                    color: overviewStatus.includes("403") ? "#991B1B" : "#92400E",
                    fontSize: "0.875rem",
                  }}
                >
                  {overviewStatus}
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "14px" }}>
                {[
                  {
                    label: "Verified Orders",
                    value: String(overview?.kpis.verified_orders_count ?? 1),
                    note: `Net Sales: ${formatPaiseToInr(overview?.kpis.net_sales_paise ?? 162500)}`,
                  },
                  {
                    label: "Pending QC / Packing",
                    value: String(overview?.kpis.pending_fulfillment_count ?? 1),
                    note: "Central Jaipur Warehouse",
                  },
                  {
                    label: "Active Courier Services",
                    value: overview
                      ? `${overview.kpis.active_couriers} / ${overview.kpis.total_couriers}`
                      : "2 / 3",
                    note: "Local allow/deny enforced (T05)",
                  },
                  {
                    label: "Open Exceptions",
                    value: String(overview?.kpis.open_exceptions_count ?? 0),
                    note: "Requires review, never forced",
                  },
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

              {/* Verified Orders Queue */}
              {overview && overview.orders.length > 0 && (
                <section
                  style={{
                    backgroundColor: dffColors.white,
                    border: `1px solid ${dffColors.border}`,
                    borderRadius: "8px",
                    padding: "20px",
                  }}
                >
                  <h2 style={{ margin: "0 0 12px", fontSize: "1rem" }}>Recent Verified Orders</h2>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
                    <thead>
                      <tr style={{ borderBottom: `1px solid ${dffColors.border}`, textAlign: "left" }}>
                        <th style={{ padding: "8px" }}>Order ID</th>
                        <th style={{ padding: "8px" }}>Method</th>
                        <th style={{ padding: "8px" }}>Payment Status</th>
                        <th style={{ padding: "8px" }}>Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.orders.map((o) => (
                        <tr key={o.order_id} style={{ borderBottom: `1px solid ${dffColors.border}` }}>
                          <td style={{ padding: "8px", fontWeight: 700 }}>{o.order_id}</td>
                          <td style={{ padding: "8px" }}>{o.payment_method.toUpperCase()}</td>
                          <td style={{ padding: "8px" }}>{o.payment_status}</td>
                          <td style={{ padding: "8px" }}>{formatPaiseToInr(o.amount_paise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}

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
                {overview && overview.exceptions.length > 0 ? (
                  <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.875rem", display: "flex", flexDirection: "column", gap: "8px" }}>
                    {overview.exceptions.map((ex) => (
                      <li key={ex.id}>
                        <strong>{ex.type}:</strong> Attempt <code>{ex.attempt_id}</code> — {ex.details}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p style={{ margin: 0, fontSize: "0.875rem", color: dffColors.mutedText }}>
                    No unresolved payment/stock reconciliation exceptions right now. Late Razorpay
                    captures or amount mismatches automatically route here without manual status
                    overrides.
                  </p>
                )}
              </section>

              {/* Contribution Margin / Profit Analytics & Consent-Gated Abandoned Cart Recovery (V1.3 Sec 14) */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "16px" }}>
                <section
                  style={{
                    backgroundColor: dffColors.white,
                    border: `1px solid ${dffColors.border}`,
                    borderRadius: "8px",
                    padding: "20px",
                  }}
                >
                  <h2 style={{ margin: "0 0 8px", fontSize: "1rem" }}>
                    Contribution Margin Analytics (Excl. GST)
                  </h2>
                  {profitSummary ? (
                    <div style={{ display: "grid", gap: "8px", fontSize: "0.8125rem" }}>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                        <div style={{ padding: "10px", borderRadius: "6px", backgroundColor: dffColors.ivory }}>
                          <div style={{ color: dffColors.mutedText }}>Net Revenue (Excl. GST)</div>
                          <strong>{formatPaiseToInr(profitSummary.total_net_revenue_excl_tax_paise)}</strong>
                        </div>
                        <div style={{ padding: "10px", borderRadius: "6px", backgroundColor: "#EEF5EF" }}>
                          <div style={{ color: dffColors.mutedText }}>Contribution Margin</div>
                          <strong style={{ color: dffColors.sage }}>
                            {formatPaiseToInr(profitSummary.total_contribution_margin_paise)} (
                            {(profitSummary.average_margin_bps / 100).toFixed(2)}%)
                          </strong>
                        </div>
                      </div>
                      <div style={{ color: dffColors.mutedText }}>
                        Orders analyzed: {profitSummary.orders_analyzed} • Variable costs (COGS,
                        packaging, freight, gateway, ads):{" "}
                        {formatPaiseToInr(profitSummary.total_variable_cost_paise)}
                      </div>
                    </div>
                  ) : (
                    <p style={{ margin: 0, fontSize: "0.8125rem", color: dffColors.mutedText }}>
                      Sign in as Owner, Manager, or Accountant to view integer-paise contribution
                      margin metrics.
                    </p>
                  )}
                </section>

                <section
                  style={{
                    backgroundColor: dffColors.white,
                    border: `1px solid ${dffColors.border}`,
                    borderRadius: "8px",
                    padding: "20px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <h2 style={{ margin: 0, fontSize: "1rem" }}>
                      Abandoned Cart Recovery ({abandonedCarts.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => void handleDispatchAbandonedRecovery()}
                      style={{
                        minHeight: "32px",
                        padding: "0 12px",
                        borderRadius: "6px",
                        border: "none",
                        backgroundColor: dffColors.brandNavy,
                        color: dffColors.white,
                        fontSize: "0.75rem",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Run Consent-Gated Batch
                    </button>
                  </div>
                  {recoveryNotice && (
                    <div style={{ fontSize: "0.75rem", color: dffColors.deepNavy, fontWeight: 600 }}>
                      {recoveryNotice}
                    </div>
                  )}
                  {abandonedCarts.length === 0 ? (
                    <p style={{ margin: 0, fontSize: "0.8125rem", color: dffColors.mutedText }}>
                      No abandoned carts queued. Recovery strictly suppresses unconsented shoppers
                      and enforces frequency caps.
                    </p>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                      {abandonedCarts.map((c) => (
                        <div
                          key={c.cart_id}
                          style={{
                            padding: "8px 10px",
                            borderRadius: "6px",
                            backgroundColor: dffColors.ivory,
                            fontSize: "0.75rem",
                            display: "flex",
                            justifyContent: "space-between",
                            gap: "8px",
                          }}
                        >
                          <span>
                            <strong>{c.cart_id}</strong> ({c.customer_id}) •{" "}
                            {formatPaiseToInr(c.subtotal_paise)}
                          </span>
                          <span style={{ color: c.marketing_consented ? dffColors.sage : "#B91C1C", fontWeight: 600 }}>
                            {c.recovered_order_id
                              ? `Recovered (${c.recovered_order_id})`
                              : c.reminder_sent
                                ? "Sent"
                                : c.marketing_consented
                                  ? "Consented"
                                  : "Suppressed (No Consent)"}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {active === "marketplaces" && <MarketplaceHubWorkspace session={session} />}
          {active === "shipping" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
              <WarehouseScanWorkspace session={session} />
              <CourierPolicyWorkspace session={session} />
            </div>
          )}
          {active === "marketing" && <CouponStudioWorkspace session={session} />}
          {active === "catalogue" && <CatalogueWorkspace session={session} />}
          {active === "customers" && <CustomersSupportWorkspace session={session} />}
          {active === "finance" && <FinanceWorkspace session={session} />}
          {active === "studio" && <WebsiteStudioWorkspace session={session} />}
          {active === "settings" && <IntegrationSettingsWorkspace session={session} />}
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
