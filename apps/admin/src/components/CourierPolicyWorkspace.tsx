import { useCallback, useEffect, useMemo, useState } from "react";
import { ShieldAlert, ShieldCheck, Truck } from "lucide-react";
import { hasPermission } from "@dff/auth";
import type { CourierPolicyRule } from "@dff/contracts";
import { dffColors } from "@dff/design-tokens";
import { formatPaiseToInr } from "@dff/validation";
import { adminFetch, toStaffPrincipal, type AdminStaffSession } from "../lib/admin-api";

const INITIAL_POLICIES: CourierPolicyRule[] = [
  {
    provider: "shiprocket",
    provider_service_id: "sr_bluedart_air",
    service_name: "BlueDart Air",
    enabled: false,
    priority: 1,
    cod_allowed: true,
    max_weight_g: 5000,
    max_freight_paise: 18000,
    excluded_states: [],
    excluded_pins: [],
    version: 3,
  },
  {
    provider: "shiprocket",
    provider_service_id: "sr_delhivery_surface",
    service_name: "Delhivery Surface",
    enabled: true,
    priority: 2,
    cod_allowed: true,
    max_weight_g: 10000,
    max_freight_paise: 15000,
    excluded_states: ["Assam"],
    excluded_pins: ["302099"],
    version: 2,
  },
  {
    provider: "shiprocket",
    provider_service_id: "sr_xpressbees",
    service_name: "XpressBees Standard",
    enabled: true,
    priority: 3,
    cod_allowed: false,
    max_weight_g: 2500,
    max_freight_paise: 10000,
    excluded_states: [],
    excluded_pins: [],
    version: 1,
  },
];

export function CourierPolicyWorkspace({ session }: { session: AdminStaffSession }) {
  const principal = toStaffPrincipal(session);
  const canManage = hasPermission(principal, "shipping.manage");

  const [policies, setPolicies] = useState<CourierPolicyRule[]>(INITIAL_POLICIES);
  const [draftEdits, setDraftEdits] = useState<
    Record<string, { priority: string; maxWeightG: string; excludedPins: string }>
  >({});
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [simPin, setSimPin] = useState("302001");
  const [simWeightG, setSimWeightG] = useState(1000);
  const [simMode, setSimMode] = useState<"prepaid" | "cod">("prepaid");
  const [simBanner, setSimBanner] = useState<string | null>(null);
  const [liveRates, setLiveRates] = useState<
    Array<{
      provider: string;
      provider_service_id: string;
      service_name: string;
      freight_paise: number;
      eta_days: number;
      cod_supported: boolean;
      mode: string;
    }>
  >([]);

  const handleCompareLiveRates = async () => {
    const res = await adminFetch<{ eligible_quotes: typeof liveRates }>(
      "/v1/admin/couriers/rates",
      session,
      {
        method: "POST",
        body: JSON.stringify({
          delivery_pin: simPin,
          delivery_state: "Rajasthan",
          gross_weight_g: simWeightG,
          payment_preference: simMode,
        }),
      },
    );
    if (res.ok) {
      if (Array.isArray(res.data.eligible_quotes)) {
        setLiveRates(res.data.eligible_quotes);
        setSimBanner(
          `Compared live rates across Blue Dart, Delhivery, Shiprocket & Shipmozo: ${res.data.eligible_quotes.length} eligible option(s).`,
        );
      }
    } else {
      setSimBanner(`Rate check (${res.status}): ${res.message}`);
    }
  };

  const loadPolicies = useCallback(async () => {
    const res = await adminFetch<{ policies: CourierPolicyRule[] }>(
      "/v1/admin/courier-policies",
      session,
    );
    if (res.ok) {
      if (Array.isArray(res.data.policies)) {
        setPolicies(res.data.policies);
      }
      setStatusBanner(null);
    } else if (res.status === 403) {
      setStatusBanner(`RBAC Denied (403): ${res.message}`);
    }
  }, [session]);

  useEffect(() => {
    void loadPolicies();
  }, [loadPolicies]);

  const patchPolicy = async (rule: CourierPolicyRule, patch: Partial<CourierPolicyRule>) => {
    const res = await adminFetch<{ policy: CourierPolicyRule }>(
      `/v1/admin/courier-policies/${encodeURIComponent(rule.provider_service_id)}`,
      session,
      {
        method: "PATCH",
        body: JSON.stringify({
          expected_version: rule.version,
          enabled: patch.enabled ?? rule.enabled,
          priority: patch.priority ?? rule.priority,
          cod_allowed: patch.cod_allowed ?? rule.cod_allowed,
          max_weight_g: patch.max_weight_g !== undefined ? patch.max_weight_g : rule.max_weight_g,
          max_freight_paise:
            patch.max_freight_paise !== undefined ? patch.max_freight_paise : rule.max_freight_paise,
          excluded_states: patch.excluded_states ?? rule.excluded_states,
          excluded_pins: patch.excluded_pins ?? rule.excluded_pins,
          reason: "Admin courier policy update",
        }),
      },
    );
    if (res.ok) {
      setPolicies((prev) =>
        prev.map((p) =>
          p.provider_service_id === rule.provider_service_id ? res.data.policy : p,
        ),
      );
      setDraftEdits((prev) => {
        const next = { ...prev };
        delete next[rule.provider_service_id];
        return next;
      });
      setStatusBanner(`Saved live policy v${res.data.policy.version} for ${rule.service_name}.`);
    } else if (res.status === 0) {
      setPolicies((prev) =>
        prev.map((p) =>
          p.provider_service_id === rule.provider_service_id
            ? { ...p, ...patch, version: p.version + 1 }
            : p,
        ),
      );
      setStatusBanner("Updated in local offline fallback mode.");
    } else {
      setStatusBanner(`Rejected (${res.status}): ${res.message}`);
    }
  };

  const getDraft = (p: CourierPolicyRule) =>
    draftEdits[p.provider_service_id] ?? {
      priority: String(p.priority),
      maxWeightG: p.max_weight_g !== null ? String(p.max_weight_g) : "",
      excludedPins: p.excluded_pins.join(", "),
    };

  const updateDraft = (
    p: CourierPolicyRule,
    field: "priority" | "maxWeightG" | "excludedPins",
    value: string,
  ) => {
    const cur = getDraft(p);
    setDraftEdits((prev) => ({
      ...prev,
      [p.provider_service_id]: { ...cur, [field]: value },
    }));
  };

  const saveRuleEdits = async (p: CourierPolicyRule) => {
    const d = getDraft(p);
    const parsedPriority = Math.max(1, Number.parseInt(d.priority, 10) || p.priority);
    const parsedMaxWeight =
      d.maxWeightG.trim() === ""
        ? null
        : Math.max(100, Number.parseInt(d.maxWeightG, 10) || (p.max_weight_g ?? 5000));
    const parsedPins = d.excludedPins
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^\d{6}$/.test(s));
    await patchPolicy(p, {
      priority: parsedPriority,
      max_weight_g: parsedMaxWeight,
      excluded_pins: parsedPins,
    });
  };

  const eligibleSimulation = useMemo(() => {
    return policies
      .filter((p) => {
        if (!p.enabled) return false;
        if (p.excluded_pins.includes(simPin.trim())) return false;
        if (p.max_weight_g !== null && simWeightG > p.max_weight_g) return false;
        if (simMode === "cod" && !p.cod_allowed) return false;
        return true;
      })
      .sort((a, b) => a.priority - b.priority);
  }, [policies, simPin, simWeightG, simMode]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <div
        style={{
          backgroundColor: dffColors.white,
          border: `1px solid ${dffColors.border}`,
          borderRadius: "8px",
          padding: "20px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
          <Truck size={18} color={dffColors.brandNavy} />
          <h2 style={{ margin: 0, fontSize: "1.125rem" }}>
            Local DFF Courier Allow / Deny Policy (T05 Authority)
          </h2>
        </div>
        <p style={{ margin: "0 0 12px", fontSize: "0.875rem", color: dffColors.mutedText }}>
          Disabling a courier excludes it immediately from Storefront checkout quotes, fallback
          selection, manual override, and new AWB dispatch. Existing AWBs are never silently altered.
        </p>

        {!canManage && (
          <div style={{ marginBottom: "12px", fontSize: "0.8125rem", color: "#92400E", backgroundColor: "#FFFBEB", padding: "8px 12px", borderRadius: "6px", border: "1px solid #D97706" }}>
            Current role (<code>{session.role}</code>, MFA={String(session.mfaVerified)}) lacks{" "}
            <code>shipping.manage</code>. Mutations will be denied by RBAC.
          </div>
        )}
        {statusBanner && (
          <div style={{ marginBottom: "12px", fontSize: "0.8125rem", color: dffColors.deepNavy }}>
            {statusBanner}
          </div>
        )}

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${dffColors.border}`, textAlign: "left" }}>
                <th style={{ padding: "10px 8px" }}>Courier Service</th>
                <th style={{ padding: "10px 8px" }}>Status</th>
                <th style={{ padding: "10px 8px" }}>Priority</th>
                <th style={{ padding: "10px 8px" }}>COD</th>
                <th style={{ padding: "10px 8px" }}>Max Weight (g)</th>
                <th style={{ padding: "10px 8px" }}>Max Freight</th>
                <th style={{ padding: "10px 8px" }}>Excluded PINs (6-digit)</th>
                <th style={{ padding: "10px 8px" }}>Save / Ver</th>
              </tr>
            </thead>
            <tbody>
              {policies.map((p) => {
                const d = getDraft(p);
                const hasEdit = Boolean(draftEdits[p.provider_service_id]);
                return (
                  <tr key={p.provider_service_id} style={{ borderBottom: `1px solid ${dffColors.border}` }}>
                    <td style={{ padding: "12px 8px", fontWeight: 600 }}>
                      {p.service_name}
                      <div style={{ fontSize: "0.75rem", color: dffColors.mutedText }}>
                        {p.provider_service_id}
                      </div>
                    </td>
                    <td style={{ padding: "12px 8px" }}>
                      <button
                        type="button"
                        onClick={() => void patchPolicy(p, { enabled: !p.enabled })}
                        style={{
                          minHeight: "34px",
                          padding: "4px 12px",
                          borderRadius: "6px",
                          border: "none",
                          backgroundColor: p.enabled ? dffColors.sage : "#DC2626",
                          color: dffColors.white,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {p.enabled ? "Enabled" : "Disabled"}
                      </button>
                    </td>
                    <td style={{ padding: "12px 8px" }}>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        aria-label={`Priority for ${p.service_name}`}
                        value={d.priority}
                        onChange={(e) => updateDraft(p, "priority", e.target.value)}
                        style={{
                          width: "56px",
                          minHeight: "32px",
                          padding: "4px 6px",
                          borderRadius: "6px",
                          border: `1px solid ${dffColors.border}`,
                        }}
                      />
                    </td>
                    <td style={{ padding: "12px 8px" }}>
                      <button
                        type="button"
                        onClick={() => void patchPolicy(p, { cod_allowed: !p.cod_allowed })}
                        style={{
                          minHeight: "32px",
                          padding: "4px 10px",
                          borderRadius: "6px",
                          border: `1px solid ${dffColors.border}`,
                          backgroundColor: p.cod_allowed ? dffColors.champagne : dffColors.ivory,
                          cursor: "pointer",
                        }}
                      >
                        {p.cod_allowed ? "Allowed" : "Prepaid Only"}
                      </button>
                    </td>
                    <td style={{ padding: "12px 8px" }}>
                      <input
                        type="number"
                        min={100}
                        step={100}
                        aria-label={`Max weight for ${p.service_name}`}
                        value={d.maxWeightG}
                        onChange={(e) => updateDraft(p, "maxWeightG", e.target.value)}
                        placeholder="No cap"
                        style={{
                          width: "84px",
                          minHeight: "32px",
                          padding: "4px 6px",
                          borderRadius: "6px",
                          border: `1px solid ${dffColors.border}`,
                        }}
                      />
                    </td>
                    <td style={{ padding: "12px 8px" }}>
                      {p.max_freight_paise !== null ? formatPaiseToInr(p.max_freight_paise) : "—"}
                    </td>
                    <td style={{ padding: "12px 8px" }}>
                      <input
                        type="text"
                        aria-label={`Excluded PINs for ${p.service_name}`}
                        value={d.excludedPins}
                        onChange={(e) => updateDraft(p, "excludedPins", e.target.value)}
                        placeholder="302099, 110099"
                        style={{
                          width: "140px",
                          minHeight: "32px",
                          padding: "4px 6px",
                          borderRadius: "6px",
                          border: `1px solid ${dffColors.border}`,
                          fontSize: "0.75rem",
                        }}
                      />
                    </td>
                    <td style={{ padding: "12px 8px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <button
                          type="button"
                          onClick={() => void saveRuleEdits(p)}
                          style={{
                            minHeight: "30px",
                            padding: "2px 10px",
                            borderRadius: "6px",
                            border: "none",
                            backgroundColor: hasEdit ? dffColors.brandNavy : dffColors.ivory,
                            color: hasEdit ? dffColors.white : dffColors.brandNavy,
                            fontSize: "0.75rem",
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          Save
                        </button>
                        <span style={{ fontSize: "0.75rem", color: dffColors.mutedText }}>
                          v{p.version}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Policy Simulator & 4-Provider Rate Comparator */}
      <div
        style={{
          backgroundColor: dffColors.white,
          border: `1px solid ${dffColors.border}`,
          borderRadius: "8px",
          padding: "20px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
          <h3 style={{ margin: 0, fontSize: "1rem" }}>
            Live Multi-Courier Rate &amp; Policy Simulator (Blue Dart • Delhivery • Shiprocket • Shipmozo)
          </h3>
          <button
            type="button"
            onClick={() => void handleCompareLiveRates()}
            style={{
              minHeight: "36px",
              padding: "0 14px",
              borderRadius: "6px",
              border: "none",
              backgroundColor: dffColors.brandNavy,
              color: dffColors.white,
              fontWeight: 600,
              fontSize: "0.8125rem",
              cursor: "pointer",
            }}
          >
            Compare Live Rates
          </button>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.8125rem", fontWeight: 600 }}>
            Delivery PIN
            <input
              value={simPin}
              onChange={(e) => setSimPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
              style={{ minHeight: "38px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.8125rem", fontWeight: 600 }}>
            Gross Weight (g)
            <input
              type="number"
              value={simWeightG}
              onChange={(e) => setSimWeightG(Number(e.target.value) || 0)}
              style={{ minHeight: "38px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.8125rem", fontWeight: 600 }}>
            Payment Mode
            <select
              value={simMode}
              onChange={(e) => setSimMode(e.target.value as "prepaid" | "cod")}
              style={{ minHeight: "38px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
            >
              <option value="prepaid">Prepaid</option>
              <option value="cod">Cash on Delivery</option>
            </select>
          </label>
        </div>

        {simBanner && (
          <div style={{ marginBottom: "12px", fontSize: "0.8125rem", color: dffColors.deepNavy, fontWeight: 600 }}>
            {simBanner}
          </div>
        )}

        {liveRates.length > 0 && (() => {
          const minFreight = Math.min(...liveRates.map((r) => r.freight_paise));
          const minEta = Math.min(...liveRates.map((r) => r.eta_days));
          return (
            <div style={{ marginBottom: "14px", padding: "12px", borderRadius: "6px", backgroundColor: dffColors.ivory, border: `1px solid ${dffColors.border}` }}>
              <div style={{ fontSize: "0.75rem", fontWeight: 700, marginBottom: "8px", color: dffColors.brandNavy }}>
                Live Provider Rate Comparison ({liveRates.length} eligible services):
              </div>
              <div style={{ display: "grid", gap: "6px" }}>
                {liveRates.map((r, idx) => {
                  const isRecommended = idx === 0;
                  const isCheapest = r.freight_paise === minFreight;
                  const isFastest = r.eta_days === minEta;
                  return (
                    <div key={r.provider_service_id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", fontSize: "0.8125rem", padding: "8px 10px", borderRadius: "4px", backgroundColor: dffColors.white, border: isRecommended ? `1px solid ${dffColors.brandNavy}` : `1px solid ${dffColors.border}` }}>
                      <span style={{ display: "inline-flex", alignItems: "center", flexWrap: "wrap", gap: "6px" }}>
                        <strong style={{ textTransform: "uppercase" }}>[{r.provider}]</strong> {r.service_name} ({r.mode})
                        {isRecommended && (
                          <span style={{ fontSize: "0.6875rem", fontWeight: 700, padding: "2px 6px", borderRadius: "999px", backgroundColor: dffColors.brandNavy, color: dffColors.white }}>
                            Recommended
                          </span>
                        )}
                        {isCheapest && (
                          <span style={{ fontSize: "0.6875rem", fontWeight: 700, padding: "2px 6px", borderRadius: "999px", backgroundColor: "#EEF5EF", color: dffColors.sage, border: `1px solid ${dffColors.sage}` }}>
                            Cheapest
                          </span>
                        )}
                        {isFastest && (
                          <span style={{ fontSize: "0.6875rem", fontWeight: 700, padding: "2px 6px", borderRadius: "999px", backgroundColor: "#FFFBEB", color: "#92400E", border: "1px solid #D97706" }}>
                            Fastest
                          </span>
                        )}
                      </span>
                      <span>
                        <strong>{formatPaiseToInr(r.freight_paise)}</strong> • {r.eta_days}d ETA • {r.cod_supported ? "COD OK" : "Prepaid Only"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {eligibleSimulation.length === 0 ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "12px",
              borderRadius: "6px",
              backgroundColor: "#FEF2F2",
              border: "1px solid #DC2626",
              color: "#991B1B",
              fontSize: "0.875rem",
            }}
          >
            <ShieldAlert size={18} />
            No eligible enabled courier for PIN {simPin} ({simWeightG}g, {simMode}). Checkout will
            block payment and preserve cart.
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "12px",
              borderRadius: "6px",
              backgroundColor: "#EEF5EF",
              border: `1px solid ${dffColors.sage}`,
              fontSize: "0.875rem",
            }}
          >
            <ShieldCheck size={18} color={dffColors.sage} />
            Eligible ranked couriers:{" "}
            <strong>{eligibleSimulation.map((c) => c.service_name).join(" → ")}</strong>
          </div>
        )}
      </div>
    </div>
  );
}
