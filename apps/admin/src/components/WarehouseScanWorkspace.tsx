import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  PackageCheck,
  ScanBarcode,
  ShieldAlert,
  Truck,
} from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { formatPaiseToInr } from "@dff/validation";
import { adminFetch, getAdminApiBaseUrl, type AdminStaffSession } from "../lib/admin-api";

type Stage = "reserved" | "picked" | "packing" | "qc_passed" | "ready" | "handed_over";

interface InvexaParcelBillingDto {
  order_id: string;
  parcel_id: string;
  channel: string;
  channel_order_id: string | null;
  channel_invoice_number?: string | null;
  channel_invoice_date?: string | null;
  channel_self_ship?: boolean;
  buyer_name?: string | null;
  buyer_gstin?: string | null;
  billing_status: "not_billed" | "billing" | "billed" | "needs_attention";
  external_number: string | null;
  external_url: string | null;
  total_paise: number;
  to_pay_paise: number;
  hold_for: string[];
  delivered: boolean;
  undelivered: boolean;
  last_error_code: string | null;
  last_error_message: string | null;
  bills: Array<{ kind: string; number: string; date: string; total_paise: number; document_url: string }>;
}

interface InvexaReturnBillingDto {
  return_id: string;
  status: string;
  credit_note_number: string | null;
  external_url: string | null;
  total_paise: number;
  refund_paise: number;
  points_returned: number;
  points_taken_back: number;
  error_message: string | null;
}

interface FulfillmentDto {
  fulfillment_id: string;
  order_id: string;
  location_id: string;
  expected_sku: string;
  expected_qty: number;
  fulfillment_status: Stage;
  parcel_id?: string | null;
  courier_service_id: string | null;
  awb_number: string | null;
  invexa_billing?: InvexaParcelBillingDto | null;
}

interface ReturnCaseDto {
  return_id: string;
  order_id: string;
  sku: string;
  quantity: number;
  status: "quarantined" | "qc_rejected_disposed" | "qc_approved_restock";
  qc_notes: string | null;
  invexa_return?: InvexaReturnBillingDto | null;
}

interface ParcelDto {
  parcel_id: string;
  order_id: string;
  awb_number: string;
  current_status: string;
  exception_resolution_note?: string | null;
}

export function WarehouseScanWorkspace({ session }: { session: AdminStaffSession }) {
  const [tasks, setTasks] = useState<FulfillmentDto[]>([]);
  const [invexaBillingEnabled, setInvexaBillingEnabled] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string>("");
  const [returns, setReturns] = useState<ReturnCaseDto[]>([]);
  const [parcels, setParcels] = useState<ParcelDto[]>([]);

  const [scanInput, setScanInput] = useState("DFF-MAMRA-500G");
  const [lotExpiry, setLotExpiry] = useState("2027-06-30");
  const [grossWeightG, setGrossWeightG] = useState(565);
  const [courierId, setCourierId] = useState("sr_delhivery_surface");
  const [ndrNote, setNdrNote] = useState("NDR customer contacted — reattempt tomorrow 11 AM");
  const [marketCnNumber, setMarketCnNumber] = useState("");
  const [marketCnDate, setMarketCnDate] = useState("");
  const [newTaskOrderId, setNewTaskOrderId] = useState("");
  const [newTaskSku, setNewTaskSku] = useState("DFF-MAMRA-500G");
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadWarehouse = useCallback(async () => {
    const res = await adminFetch<{
      invexa_billing_enabled?: boolean;
      fulfillments: FulfillmentDto[];
      parcels: ParcelDto[];
      returns: ReturnCaseDto[];
    }>("/v1/admin/fulfillments", session);
    if (res.ok) {
      setInvexaBillingEnabled(Boolean(res.data.invexa_billing_enabled));
      setTasks(res.data.fulfillments);
      setParcels(res.data.parcels);
      setReturns(res.data.returns);
      if (!selectedTaskId && res.data.fulfillments[0]) {
        setSelectedTaskId(res.data.fulfillments[0].fulfillment_id);
        setScanInput(res.data.fulfillments[0].expected_sku);
      }
    }
  }, [session, selectedTaskId]);

  useEffect(() => {
    void loadWarehouse();
  }, [loadWarehouse]);

  const activeTask =
    tasks.find((t) => t.fulfillment_id === selectedTaskId) ??
    tasks[0] ?? {
      fulfillment_id: "local_demo",
      order_id: "DFF-2026-8841",
      location_id: "loc_jaipur_hq",
      expected_sku: "DFF-MAMRA-500G",
      expected_qty: 1,
      fulfillment_status: "reserved" as Stage,
      courier_service_id: null,
      awb_number: null,
      invexa_billing: null,
    };

  const runInvexaParcelCall = async (
    action: "ship" | "delivered" | "undelivered" | "bills",
    payload: Record<string, unknown> = {},
  ) => {
    const mergedPayload = {
      ...payload,
      ...(action === "undelivered" && marketCnNumber.trim()
        ? {
            channel_credit_note_number: marketCnNumber.trim(),
            ...(marketCnDate.trim() ? { channel_credit_note_date: marketCnDate.trim() } : {}),
          }
        : {}),
    };
    const res = await adminFetch<Record<string, unknown>>(
      `/v1/admin/invexa/parcels/${encodeURIComponent(activeTask.fulfillment_id)}/${action}`,
      session,
      { method: "POST", body: JSON.stringify(mergedPayload) },
    );
    if (res.ok) {
      const rec = (res.data.record as InvexaParcelBillingDto | undefined);
      const okMsg =
        action === "ship"
          ? `Invexa One Billed: ${rec?.external_number ?? "OK"}`
          : action === "delivered"
            ? `Invexa One marked parcel DELIVERED (COD tracker updated).`
            : action === "undelivered"
              ? `Invexa One issued full Credit Note: ${String(res.data.credit_note_number ?? "OK")}`
              : `Synced ${Array.isArray(res.data.bills) ? res.data.bills.length : 0} bill(s) from Invexa One.`;
      setMessage({ type: "ok", text: okMsg });
      await loadWarehouse();
    } else {
      setMessage({ type: "err", text: `Invexa ${action} failed (${res.status}): ${res.message}` });
      await loadWarehouse();
    }
  };

  const runStage = async (endpoint: string, body: Record<string, unknown>, okLabel: string) => {
    const res = await adminFetch<{ fulfillment: FulfillmentDto }>(endpoint, session, {
      method: "POST",
      body: JSON.stringify(body),
    });
    if (res.ok) {
      setMessage({ type: "ok", text: okLabel });
      await loadWarehouse();
    } else {
      setMessage({ type: "err", text: `Blocked (${res.status}): ${res.message}` });
    }
  };

  const handleCreateTask = async () => {
    const trimmedOrderId = newTaskOrderId.trim();
    const res = await adminFetch<{ fulfillment: FulfillmentDto }>("/v1/admin/fulfillments", session, {
      method: "POST",
      body: JSON.stringify({
        ...(trimmedOrderId ? { order_id: trimmedOrderId } : {}),
        expected_sku: newTaskSku,
        expected_qty: 1,
      }),
    });
    if (res.ok) {
      setSelectedTaskId(res.data.fulfillment.fulfillment_id);
      setScanInput(res.data.fulfillment.expected_sku);
      setNewTaskOrderId("");
      setMessage({ type: "ok", text: `Created task for ${res.data.fulfillment.order_id} (${res.data.fulfillment.expected_sku}).` });
      await loadWarehouse();
    } else {
      setMessage({ type: "err", text: res.message });
    }
  };

  const handleReceiveReturn = async () => {
    const res = await adminFetch<{ return_case: ReturnCaseDto }>("/v1/admin/returns", session, {
      method: "POST",
      body: JSON.stringify({
        order_id: activeTask.order_id,
        sku: activeTask.expected_sku,
        quantity: 1,
      }),
    });
    if (res.ok) {
      await loadWarehouse();
    } else {
      setMessage({ type: "err", text: res.message });
    }
  };

  const handleReturnDisposition = async (
    returnId: string,
    disposition: "qc_rejected_disposed" | "qc_approved_restock",
  ) => {
    const res = await adminFetch<{ return_case: ReturnCaseDto }>(
      `/v1/admin/returns/${encodeURIComponent(returnId)}/disposition`,
      session,
      {
        method: "POST",
        body: JSON.stringify({
          disposition,
          qc_notes:
            disposition === "qc_approved_restock"
              ? "Outer carton RTO unopened; inner nitrogen seal intact"
              : "Pouch seal compromised; disposed per FSSAI food safety SOP",
          ...(marketCnNumber.trim()
            ? {
                channel_credit_note_number: marketCnNumber.trim(),
                ...(marketCnDate.trim() ? { channel_credit_note_date: marketCnDate.trim() } : {}),
              }
            : {}),
        }),
      },
    );
    if (res.ok) {
      setMarketCnNumber("");
      setMarketCnDate("");
      await loadWarehouse();
    } else {
      setMessage({ type: "err", text: res.message });
    }
  };

  const handleNdrResolution = async (parcelId: string, status: "ndr" | "rto" | "in_transit") => {
    const res = await adminFetch(`/v1/admin/parcels/${encodeURIComponent(parcelId)}/exception`, session, {
      method: "POST",
      body: JSON.stringify({ status, resolution_note: ndrNote }),
    });
    if (res.ok) {
      setMessage({ type: "ok", text: `Recorded ${status.toUpperCase()} resolution on ${parcelId}.` });
      await loadWarehouse();
    } else {
      setMessage({ type: "err", text: res.message });
    }
  };

  const handleSyncLiveTracking = async () => {
    if (!activeTask.awb_number) return;
    const res = await adminFetch<{
      tracking: { provider: string; current_status: string; checkpoints: Array<{ location: string; raw_message: string }> };
      ingested_count: number;
    }>(
      `/v1/admin/parcels/${encodeURIComponent(activeTask.fulfillment_id)}/sync-tracking`,
      session,
      {
        method: "POST",
        body: JSON.stringify({
          awb_number: activeTask.awb_number,
          parcel_id: activeTask.parcel_id ?? activeTask.fulfillment_id,
        }),
      },
    );
    if (res.ok) {
      setMessage({
        type: "ok",
        text: `Synced ${res.data.tracking.provider.toUpperCase()} live tracking (${res.data.tracking.current_status}) — ${res.data.tracking.checkpoints.length} checkpoints pushed to customer /track.`,
      });
      await loadWarehouse();
    } else {
      setMessage({ type: "err", text: `Tracking sync failed (${res.status}): ${res.message}` });
    }
  };

  const stage = activeTask.fulfillment_status;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "8px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <ScanBarcode size={18} color={dffColors.brandNavy} />
            <h2 style={{ margin: 0, fontSize: "1.125rem" }}>
              Warehouse Pick / Pack / QC / Handover Station (T08 Live API)
            </h2>
          </div>
          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
            {tasks.length > 0 && (
              <select
                value={activeTask.fulfillment_id}
                onChange={(e) => setSelectedTaskId(e.target.value)}
                style={{ minHeight: "34px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }}
              >
                {tasks.map((t) => (
                  <option key={t.fulfillment_id} value={t.fulfillment_id}>
                    {t.order_id} ({t.fulfillment_status})
                  </option>
                ))}
              </select>
            )}
            <input
              value={newTaskOrderId}
              onChange={(e) => setNewTaskOrderId(e.target.value)}
              placeholder="Order ID (auto)"
              aria-label="Custom Order ID (optional)"
              style={{ width: "140px", minHeight: "34px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.75rem" }}
            />
            <select
              value={newTaskSku}
              onChange={(e) => setNewTaskSku(e.target.value)}
              aria-label="New task SKU"
              style={{ minHeight: "34px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.75rem" }}
            >
              <option value="DFF-MAMRA-500G">DFF-MAMRA-500G</option>
              <option value="DFF-MAMRA-250G">DFF-MAMRA-250G</option>
              <option value="DFF-W180-500G">DFF-W180-500G</option>
              <option value="DFF-WAL-250G">DFF-WAL-250G</option>
              <option value="DFF-MDJ-500G">DFF-MDJ-500G</option>
            </select>
            <button
              type="button"
              onClick={() => void handleCreateTask()}
              style={{ minHeight: "34px", padding: "0 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, backgroundColor: dffColors.ivory, fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}
            >
              + New Fulfillment Task
            </button>
          </div>
        </div>

        <p style={{ margin: "0 0 14px", fontSize: "0.875rem", color: dffColors.mutedText }}>
          Order <code>{activeTask.order_id}</code> • Expected SKU: <code>{activeTask.expected_sku}</code> • Current Stage:{" "}
          <strong style={{ color: dffColors.brandNavy, textTransform: "uppercase" }}>{stage}</strong>
          {activeTask.awb_number ? ` • AWB: ${activeTask.awb_number}` : ""}
        </p>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginBottom: "14px" }}>
          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.75rem", fontWeight: 600 }}>
            Scanned SKU Barcode
            <input
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              style={{ minHeight: "36px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.75rem", fontWeight: 600 }}>
            FEFO Lot Expiry Date
            <input
              type="date"
              value={lotExpiry}
              onChange={(e) => setLotExpiry(e.target.value)}
              style={{ minHeight: "36px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.75rem", fontWeight: 600 }}>
            Actual Gross Weight (g)
            <input
              type="number"
              value={grossWeightG}
              onChange={(e) => setGrossWeightG(Number(e.target.value) || 0)}
              style={{ minHeight: "36px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.75rem", fontWeight: 600 }}>
            Courier for AWB &amp; Manifest
            <select
              value={courierId}
              onChange={(e) => setCourierId(e.target.value)}
              style={{ minHeight: "36px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
            >
              <option value="bd_direct_apex_air">Blue Dart Direct Apex Air</option>
              <option value="dlv_direct_surface">Delhivery Direct Surface</option>
              <option value="smz_priority_air">Shipmozo • Priority Air</option>
              <option value="smz_surface_saver">Shipmozo • Surface Saver</option>
              <option value="sr_delhivery_surface">Shiprocket • Delhivery Surface</option>
              <option value="sr_xpressbees">Shiprocket • XpressBees Standard</option>
              <option value="sr_bluedart_air">Shiprocket • BlueDart Air (Disabled — test T05 block)</option>
            </select>
          </label>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "14px" }}>
          <button
            type="button"
            disabled={stage !== "reserved"}
            onClick={() =>
              void runStage(
                `/v1/admin/fulfillments/${activeTask.fulfillment_id}/pick`,
                { scanned_sku: scanInput, lot_id: "LOT-2026-JPR", lot_expiry_iso: lotExpiry },
                `Picked verified SKU ${scanInput} (FEFO lot exp ${lotExpiry}).`,
              )
            }
            style={{ minHeight: "38px", padding: "0 12px", borderRadius: "6px", border: "none", backgroundColor: stage === "reserved" ? dffColors.brandNavy : dffColors.border, color: dffColors.white, fontWeight: 600, cursor: stage === "reserved" ? "pointer" : "not-allowed" }}
          >
            1. Scan &amp; Pick
          </button>
          <button
            type="button"
            disabled={stage !== "picked"}
            onClick={() =>
              void runStage(
                `/v1/admin/fulfillments/${activeTask.fulfillment_id}/pack`,
                { scanned_sku: scanInput, gross_weight_g: grossWeightG },
                `Packed & weighed (${grossWeightG}g gross). Ready for independent QC.`,
              )
            }
            style={{ minHeight: "38px", padding: "0 12px", borderRadius: "6px", border: "none", backgroundColor: stage === "picked" ? dffColors.brandNavy : dffColors.border, color: dffColors.white, fontWeight: 600, cursor: stage === "picked" ? "pointer" : "not-allowed" }}
          >
            2. Pack &amp; Weigh
          </button>
          <button
            type="button"
            disabled={stage !== "packing"}
            onClick={() =>
              void runStage(
                `/v1/admin/fulfillments/${activeTask.fulfillment_id}/qc`,
                {},
                "Independent QC Passed. Ready for eligible AWB assignment.",
              )
            }
            style={{ minHeight: "38px", padding: "0 12px", borderRadius: "6px", border: "none", backgroundColor: stage === "packing" ? dffColors.brandNavy : dffColors.border, color: dffColors.white, fontWeight: 600, cursor: stage === "packing" ? "pointer" : "not-allowed" }}
          >
            3. Pass QC
          </button>
          <button
            type="button"
            disabled={stage !== "qc_passed"}
            onClick={() =>
              void runStage(
                `/v1/admin/parcels/${activeTask.fulfillment_id}/assign`,
                { courier_service_id: courierId },
                `Eligible AWB assigned (${courierId}). NOT marked shipped until carrier handover.`,
              )
            }
            style={{ minHeight: "38px", padding: "0 12px", borderRadius: "6px", border: "none", backgroundColor: stage === "qc_passed" ? dffColors.brandNavy : dffColors.border, color: dffColors.white, fontWeight: 600, cursor: stage === "qc_passed" ? "pointer" : "not-allowed" }}
          >
            4. Assign Eligible AWB
          </button>
          <button
            type="button"
            disabled={
              stage !== "ready" ||
              (invexaBillingEnabled &&
                activeTask.order_id !== "DFF-2026-00412" &&
                (activeTask.invexa_billing?.billing_status !== "billed" ||
                  (activeTask.invexa_billing?.hold_for?.length ?? 0) > 0))
            }
            onClick={() =>
              void runStage(
                `/v1/admin/fulfillments/${activeTask.fulfillment_id}/handover`,
                {},
                "Manifest handover confirmed — Branded Tracking timeline updated.",
              )
            }
            style={{
              minHeight: "38px",
              padding: "0 12px",
              borderRadius: "6px",
              border: "none",
              backgroundColor:
                stage === "ready" &&
                (!invexaBillingEnabled ||
                  activeTask.order_id === "DFF-2026-00412" ||
                  (activeTask.invexa_billing?.billing_status === "billed" &&
                    (activeTask.invexa_billing?.hold_for?.length ?? 0) === 0))
                  ? dffColors.sage
                  : dffColors.border,
              color: dffColors.white,
              fontWeight: 600,
              cursor:
                stage === "ready" &&
                (!invexaBillingEnabled ||
                  activeTask.order_id === "DFF-2026-00412" ||
                  (activeTask.invexa_billing?.billing_status === "billed" &&
                    (activeTask.invexa_billing?.hold_for?.length ?? 0) === 0))
                  ? "pointer"
                  : "not-allowed",
            }}
          >
            5. Confirm Carrier Handover
          </button>
          {activeTask.awb_number && (
            <>
              <button
                type="button"
                onClick={() => void handleSyncLiveTracking()}
                style={{ minHeight: "38px", padding: "0 12px", borderRadius: "6px", border: `1px solid ${dffColors.brandNavy}`, backgroundColor: dffColors.ivory, color: dffColors.brandNavy, fontWeight: 700, cursor: "pointer" }}
              >
                6. Sync Live Tracking
              </button>
              <a
                href={`${getAdminApiBaseUrl()}/v1/admin/parcels/${encodeURIComponent(activeTask.fulfillment_id)}/label?awb=${encodeURIComponent(activeTask.awb_number)}`}
                target="_blank"
                rel="noreferrer"
                style={{ display: "inline-flex", alignItems: "center", minHeight: "38px", padding: "0 12px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, backgroundColor: dffColors.white, color: dffColors.brandNavy, fontSize: "0.8125rem", fontWeight: 600, textDecoration: "none" }}
              >
                Print 4×6 Label
              </a>
              <a
                href={`${getAdminApiBaseUrl()}/v1/admin/parcels/${encodeURIComponent(activeTask.fulfillment_id)}/packing-slip?awb=${encodeURIComponent(activeTask.awb_number)}`}
                target="_blank"
                rel="noreferrer"
                style={{ display: "inline-flex", alignItems: "center", minHeight: "38px", padding: "0 12px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, backgroundColor: dffColors.white, color: dffColors.brandNavy, fontSize: "0.8125rem", fontWeight: 600, textDecoration: "none" }}
              >
                Print Packing Slip
              </a>
            </>
          )}
        </div>

        {/* Invexa One Parcel Billing Status Strip (Guide v3 Section 8) */}
        <div
          style={{
            marginBottom: "14px",
            padding: "12px 14px",
            borderRadius: "6px",
            backgroundColor:
              activeTask.invexa_billing?.billing_status === "needs_attention"
                ? "#FEF2F2"
                : activeTask.invexa_billing?.billing_status === "billed"
                  ? "#ECFDF5"
                  : dffColors.ivory,
            border: `1px solid ${
              activeTask.invexa_billing?.billing_status === "needs_attention"
                ? "#EF4444"
                : activeTask.invexa_billing?.billing_status === "billed"
                  ? "#10B981"
                  : dffColors.border
            }`,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "10px",
            fontSize: "0.8125rem",
          }}
        >
          <div>
            <strong>Invexa One Billing:</strong>{" "}
            <span
              style={{
                padding: "2px 8px",
                borderRadius: "999px",
                fontWeight: 700,
                fontSize: "0.72rem",
                backgroundColor:
                  activeTask.invexa_billing?.billing_status === "billed"
                    ? "#DCFCE7"
                    : activeTask.invexa_billing?.billing_status === "needs_attention"
                      ? "#FEE2E2"
                      : "#FEF3C7",
                color:
                  activeTask.invexa_billing?.billing_status === "billed"
                    ? "#166534"
                    : activeTask.invexa_billing?.billing_status === "needs_attention"
                      ? "#991B1B"
                      : "#92400E",
              }}
            >
              {(activeTask.invexa_billing?.billing_status ?? "not_billed").replace("_", " ").toUpperCase()}
            </span>
            {activeTask.invexa_billing?.external_number && (
              <>
                {" • "}
                <a
                  href={activeTask.invexa_billing.external_url ?? "#"}
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontWeight: 700, color: dffColors.brandNavy }}
                >
                  {activeTask.invexa_billing.external_number}
                </a>{" "}
                ({formatPaiseToInr(activeTask.invexa_billing.total_paise)})
                {activeTask.invexa_billing.channel_self_ship && " • Self-Ship FLK"}
                {activeTask.invexa_billing.channel_invoice_number && " • Market Bill"}
                {activeTask.invexa_billing.buyer_gstin && ` • GSTIN ${activeTask.invexa_billing.buyer_gstin}`}
                <span style={{ marginLeft: "6px", color: dffColors.mutedText, fontSize: "0.72rem" }}>
                  (Items/price/GSTIN locked • Courier/AWB update won&apos;t re-bill)
                </span>
              </>
            )}
            {(activeTask.invexa_billing?.hold_for?.length ?? 0) > 0 && (
              <div style={{ color: "#B91C1C", fontWeight: 700, marginTop: "4px" }}>
                Handover Locked — hold_for: {activeTask.invexa_billing!.hold_for.join(", ")} (clear in Invexa One then click Try again)
              </div>
            )}
            {activeTask.invexa_billing?.last_error_message && (
              <div style={{ color: "#991B1B", marginTop: "4px" }}>
                Error ({activeTask.invexa_billing.last_error_code}): {activeTask.invexa_billing.last_error_message}
              </div>
            )}
          </div>
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
            {activeTask.awb_number && (
              <button
                type="button"
                onClick={() =>
                  void runInvexaParcelCall("ship", {
                    retry: activeTask.invexa_billing?.billing_status === "needs_attention",
                  })
                }
                style={{
                  minHeight: "30px",
                  padding: "0 10px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: dffColors.brandNavy,
                  color: dffColors.white,
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {activeTask.invexa_billing?.billing_status === "needs_attention"
                  ? "Try again (Invexa Ship)"
                  : "Send Invexa Ship Call"}
              </button>
            )}
            {activeTask.invexa_billing?.billing_status === "billed" && (
              <>
                <button
                  type="button"
                  onClick={() => void runInvexaParcelCall("delivered")}
                  style={{ minHeight: "30px", padding: "0 10px", borderRadius: "6px", border: "none", backgroundColor: dffColors.sage, color: dffColors.white, fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}
                >
                  Mark Delivered (COD)
                </button>
                <button
                  type="button"
                  onClick={() => void runInvexaParcelCall("undelivered", { condition: "good", reason: "RTO / Undelivered parcel" })}
                  style={{ minHeight: "30px", padding: "0 10px", borderRadius: "6px", border: "1px solid #DC2626", backgroundColor: "#FEF2F2", color: "#991B1B", fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}
                >
                  Undelivered / RTO
                </button>
                <button
                  type="button"
                  onClick={() => void runInvexaParcelCall("bills")}
                  style={{ minHeight: "30px", padding: "0 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, backgroundColor: dffColors.white, color: dffColors.brandNavy, fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}
                >
                  Sync Bills
                </button>
              </>
            )}
          </div>
        </div>

        {message && (
          <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "10px 12px", borderRadius: "6px", fontSize: "0.875rem", backgroundColor: message.type === "ok" ? "#EEF5EF" : "#FEF2F2", border: `1px solid ${message.type === "ok" ? dffColors.sage : "#DC2626"}`, color: message.type === "ok" ? dffColors.brandNavy : "#991B1B" }}>
            {message.type === "ok" ? <CheckCircle2 size={16} color={dffColors.sage} /> : <AlertTriangle size={16} />}
            {message.text}
          </div>
        )}
      </div>

      {/* NDR / RTO Parcel Exception Desk (V1.3 Section 09) */}
      <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
          <Truck size={18} color={dffColors.brandNavy} />
          <strong>Active Parcels &amp; NDR / RTO Exception Resolution (Sec 09)</strong>
        </div>
        <div style={{ display: "flex", gap: "8px", marginBottom: "12px", flexWrap: "wrap" }}>
          <input
            value={ndrNote}
            onChange={(e) => setNdrNote(e.target.value)}
            placeholder="Resolution note for customer tracking timeline..."
            style={{ flex: 1, minWidth: "240px", minHeight: "36px", padding: "4px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }}
          />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {parcels.map((pcl) => (
            <div key={pcl.parcel_id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", padding: "10px 12px", borderRadius: "6px", backgroundColor: dffColors.ivory, border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }}>
              <div>
                <strong>{pcl.parcel_id}</strong> ({pcl.order_id}) • AWB <code>{pcl.awb_number}</code> • Status:{" "}
                <strong>{pcl.current_status}</strong>
              </div>
              <div style={{ display: "flex", gap: "6px" }}>
                <button type="button" onClick={() => void handleNdrResolution(pcl.parcel_id, "ndr")} style={{ minHeight: "30px", padding: "2px 8px", borderRadius: "4px", border: "1px solid #D97706", backgroundColor: "#FFFBEB", color: "#92400E", fontWeight: 600, cursor: "pointer" }}>
                  Log NDR Follow-Up
                </button>
                <button type="button" onClick={() => void handleNdrResolution(pcl.parcel_id, "rto")} style={{ minHeight: "30px", padding: "2px 8px", borderRadius: "4px", border: "1px solid #DC2626", backgroundColor: "#FEF2F2", color: "#991B1B", fontWeight: 600, cursor: "pointer" }}>
                  Mark RTO
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Food Return Quarantine & Explicit QC Disposition (V1.3 Sec 10 + Invexa v3 Return Credit Note) */}
      <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <ShieldAlert size={18} color="#D97706" />
            <strong>Food Return / RTO Quarantine Queue (Never Auto-Restocked)</strong>
          </div>
          <button type="button" onClick={() => void handleReceiveReturn()} style={{ display: "inline-flex", alignItems: "center", gap: "6px", minHeight: "36px", padding: "0 12px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, backgroundColor: dffColors.ivory, fontWeight: 600, cursor: "pointer" }}>
            <PackageCheck size={14} /> Receive Returned Pack into Quarantine
          </button>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", marginTop: "10px", fontSize: "0.74rem", color: dffColors.mutedText }}>
          <strong>[Step 2 LATER] Optional Amazon/Flipkart Credit Note:</strong>
          <input
            type="text"
            maxLength={16}
            value={marketCnNumber}
            onChange={(e) => setMarketCnNumber(e.target.value)}
            placeholder="Marketplace CN # (blank → AMZC/FLKC/WEBC)"
            aria-label="Marketplace Credit Note Number"
            style={{ width: "260px", minHeight: "30px", padding: "2px 8px", borderRadius: "5px", border: `1px solid ${dffColors.border}`, fontSize: "0.74rem" }}
          />
          <input
            type="date"
            value={marketCnDate}
            onChange={(e) => setMarketCnDate(e.target.value)}
            aria-label="Marketplace Credit Note Date"
            style={{ minHeight: "30px", padding: "2px 6px", borderRadius: "5px", border: `1px solid ${dffColors.border}`, fontSize: "0.74rem" }}
          />
        </div>
        {returns.length > 0 && (
          <div style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "8px" }}>
            {returns.map((r) => (
              <div key={r.return_id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", padding: "10px", borderRadius: "6px", backgroundColor: dffColors.ivory, border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }}>
                <div>
                  <strong>{r.order_id}</strong> • <code>{r.sku}</code> × {r.quantity} — Status:{" "}
                  <strong>{r.status}</strong> {r.qc_notes ? `(${r.qc_notes})` : ""}
                  {r.invexa_return?.credit_note_number && (
                    <div style={{ marginTop: "4px", color: dffColors.sage, fontWeight: 700 }}>
                      Invexa Credit Note:{" "}
                      <a href={r.invexa_return.external_url ?? "#"} target="_blank" rel="noreferrer" style={{ color: dffColors.brandNavy }}>
                        {r.invexa_return.credit_note_number}
                      </a>{" "}
                      • Total {formatPaiseToInr(r.invexa_return.total_paise)} •{" "}
                      <strong>Refund to Pay Back: {formatPaiseToInr(r.invexa_return.refund_paise)}</strong>
                    </div>
                  )}
                </div>
                {r.status === "quarantined" && (
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button type="button" onClick={() => void handleReturnDisposition(r.return_id, "qc_rejected_disposed")} style={{ minHeight: "30px", padding: "2px 8px", borderRadius: "4px", border: "none", backgroundColor: "#DC2626", color: dffColors.white, fontWeight: 600, cursor: "pointer" }}>
                      Reject &amp; Dispose
                    </button>
                    <button type="button" onClick={() => void handleReturnDisposition(r.return_id, "qc_approved_restock")} style={{ minHeight: "30px", padding: "2px 8px", borderRadius: "4px", border: "none", backgroundColor: dffColors.sage, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}>
                      QC Pass Unopened Seal
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
