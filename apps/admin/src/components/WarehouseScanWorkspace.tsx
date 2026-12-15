import { useState } from "react";
import { AlertTriangle, CheckCircle2, PackageCheck, ScanBarcode, ShieldAlert } from "lucide-react";
import { dffColors } from "@dff/design-tokens";

type Stage = "reserved" | "picked" | "packing" | "qc_passed" | "ready" | "handed_over";

export function WarehouseScanWorkspace() {
  const expectedSku = "DFF-MAMRA-500G";
  const [stage, setStage] = useState<Stage>("reserved");
  const [scanInput, setScanInput] = useState("DFF-MAMRA-500G");
  const [lotExpiry, setLotExpiry] = useState("2027-06-30");
  const [grossWeightG, setGrossWeightG] = useState(565);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [quarantinedReturns, setQuarantinedReturns] = useState<string[]>([]);

  const handlePickScan = () => {
    if (scanInput.trim().toUpperCase() !== expectedSku) {
      setMessage({ type: "err", text: `Blocked (T08): Scanned SKU "${scanInput}" does not match expected ${expectedSku}.` });
      return;
    }
    if (Date.parse(lotExpiry) <= Date.now()) {
      setMessage({ type: "err", text: `Blocked (FEFO / T08): Lot expiry ${lotExpiry} is expired.` });
      return;
    }
    setStage("picked");
    setMessage({ type: "ok", text: `Picked verified SKU ${expectedSku} (Lot exp ${lotExpiry}).` });
  };

  const handlePack = () => {
    if (grossWeightG <= 0) {
      setMessage({ type: "err", text: "Gross weight must be positive." });
      return;
    }
    setStage("packing");
    setMessage({ type: "ok", text: `Packed & weighed (${grossWeightG}g gross). Ready for independent QC.` });
  };

  const handleQc = () => {
    setStage("qc_passed");
    setMessage({ type: "ok", text: "QC Passed & seal verified. Eligible for AWB assignment." });
  };

  const handleAssignAwb = () => {
    setStage("ready");
    setMessage({ type: "ok", text: "AWB DLV9941028 assigned (Delhivery Surface). NOT marked shipped until carrier handover." });
  };

  const handleHandover = () => {
    setStage("handed_over");
    setMessage({ type: "ok", text: "Manifest handover confirmed — parcel transitioned to picked_up." });
  };

  const logFoodReturn = () => {
    setQuarantinedReturns((prev) => [
      `RET-${100 + prev.length + 1} (${expectedSku}) — QUARANTINED (auto_restock=false)`,
      ...prev,
    ]);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
          <ScanBarcode size={18} color={dffColors.brandNavy} />
          <h2 style={{ margin: 0, fontSize: "1.125rem" }}>Warehouse Pick / Pack / QC / Handover Station (T08)</h2>
        </div>
        <p style={{ margin: "0 0 14px", fontSize: "0.875rem", color: dffColors.mutedText }}>
          Order <code>DFF-2026-8841</code> • Expected SKU: <code>{expectedSku}</code> • Current Stage:{" "}
          <strong style={{ color: dffColors.brandNavy, textTransform: "uppercase" }}>{stage}</strong>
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
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "14px" }}>
          <button type="button" disabled={stage !== "reserved"} onClick={handlePickScan} style={{ minHeight: "38px", padding: "0 12px", borderRadius: "6px", border: "none", backgroundColor: stage === "reserved" ? dffColors.brandNavy : dffColors.border, color: dffColors.white, fontWeight: 600, cursor: stage === "reserved" ? "pointer" : "not-allowed" }}>
            1. Scan &amp; Pick
          </button>
          <button type="button" disabled={stage !== "picked"} onClick={handlePack} style={{ minHeight: "38px", padding: "0 12px", borderRadius: "6px", border: "none", backgroundColor: stage === "picked" ? dffColors.brandNavy : dffColors.border, color: dffColors.white, fontWeight: 600, cursor: stage === "picked" ? "pointer" : "not-allowed" }}>
            2. Pack &amp; Weigh
          </button>
          <button type="button" disabled={stage !== "packing"} onClick={handleQc} style={{ minHeight: "38px", padding: "0 12px", borderRadius: "6px", border: "none", backgroundColor: stage === "packing" ? dffColors.brandNavy : dffColors.border, color: dffColors.white, fontWeight: 600, cursor: stage === "packing" ? "pointer" : "not-allowed" }}>
            3. Pass QC
          </button>
          <button type="button" disabled={stage !== "qc_passed"} onClick={handleAssignAwb} style={{ minHeight: "38px", padding: "0 12px", borderRadius: "6px", border: "none", backgroundColor: stage === "qc_passed" ? dffColors.brandNavy : dffColors.border, color: dffColors.white, fontWeight: 600, cursor: stage === "qc_passed" ? "pointer" : "not-allowed" }}>
            4. Assign Eligible AWB
          </button>
          <button type="button" disabled={stage !== "ready"} onClick={handleHandover} style={{ minHeight: "38px", padding: "0 12px", borderRadius: "6px", border: "none", backgroundColor: stage === "ready" ? dffColors.sage : dffColors.border, color: dffColors.white, fontWeight: 600, cursor: stage === "ready" ? "pointer" : "not-allowed" }}>
            5. Confirm Carrier Handover
          </button>
          <button type="button" onClick={() => { setStage("reserved"); setMessage(null); }} style={{ minHeight: "38px", padding: "0 12px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, backgroundColor: dffColors.ivory, cursor: "pointer" }}>
            Reset Demo
          </button>
        </div>

        {message && (
          <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "10px 12px", borderRadius: "6px", fontSize: "0.875rem", backgroundColor: message.type === "ok" ? "#EEF5EF" : "#FEF2F2", border: `1px solid ${message.type === "ok" ? dffColors.sage : "#DC2626"}`, color: message.type === "ok" ? dffColors.brandNavy : "#991B1B" }}>
            {message.type === "ok" ? <CheckCircle2 size={16} color={dffColors.sage} /> : <AlertTriangle size={16} />}
            {message.text}
          </div>
        )}
      </div>

      {/* Food Return Quarantine */}
      <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <ShieldAlert size={18} color="#D97706" />
            <strong>Food Return / RTO Quarantine Queue (Never Auto-Restocked)</strong>
          </div>
          <button type="button" onClick={logFoodReturn} style={{ display: "inline-flex", alignItems: "center", gap: "6px", minHeight: "36px", padding: "0 12px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, backgroundColor: dffColors.ivory, fontWeight: 600, cursor: "pointer" }}>
            <PackageCheck size={14} /> Receive Returned Pack into Quarantine
          </button>
        </div>
        {quarantinedReturns.length > 0 && (
          <ul style={{ margin: "12px 0 0", paddingLeft: "18px", fontSize: "0.8125rem", color: "#92400E" }}>
            {quarantinedReturns.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
