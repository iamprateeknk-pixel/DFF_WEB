"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, Clock, PackageCheck, Search, Truck } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { formatUtcToIst } from "@dff/ui";
import { StorefrontShell } from "@/components/StorefrontShell";
import { useLanguage } from "@/components/LanguageContext";
import { getApiBaseUrl } from "@/lib/collections";

interface ParcelView {
  parcel_id: string;
  carrier_name: string;
  awb_number: string;
  current_status: string;
  estimated_delivery_date?: string | null;
  exception_resolution_note?: string | null;
  last_synced_at: string;
  events: Array<{
    provider_event_key: string;
    status: string;
    description: string;
    occurred_at: string;
  }>;
}

const DEMO_VIEW: { order_id: string; recipient_city_state: string; parcels: ParcelView[] } = {
  order_id: "DFF-2026-00412",
  recipient_city_state: "Jaipur, Rajasthan",
  parcels: [
    {
      parcel_id: "PCL-2026-00412-A",
      carrier_name: "Delhivery Surface (Enabled DFF Policy)",
      awb_number: "DLV9845120341",
      current_status: "in_transit",
      estimated_delivery_date: "2026-12-17",
      last_synced_at: "2026-12-16T04:10:00Z",
      events: [
        {
          provider_event_key: "ev_1",
          status: "awb_assigned",
          description: "Quality Check Passed, Sealed & Eligible AWB Assigned",
          occurred_at: "2026-12-15T06:00:00Z",
        },
        {
          provider_event_key: "ev_2",
          status: "picked_up",
          description: "Handed Over to Carrier (Manifest #MNF-118)",
          occurred_at: "2026-12-15T08:35:00Z",
        },
        {
          provider_event_key: "ev_3",
          status: "in_transit",
          description: "In Transit — Jaipur Hub",
          occurred_at: "2026-12-15T11:50:00Z",
        },
      ],
    },
  ],
};

function TrackingLookupInner() {
  const { lang } = useLanguage();
  const searchParams = useSearchParams();
  const initialToken = searchParams.get("token") ?? "";
  const [tokenInput, setTokenInput] = useState(initialToken);
  const [view, setView] = useState(DEMO_VIEW);
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchToken = async (tok: string) => {
    const clean = tok.trim();
    if (!clean) {
      setView(DEMO_VIEW);
      setLookupMessage(null);
      return;
    }
    setLoading(true);
    setLookupMessage(null);
    try {
      const res = await fetch(`${getApiBaseUrl()}/v1/tracking/${encodeURIComponent(clean)}`);
      if (!res.ok) {
        const errBody = (await res.json()) as { message?: string };
        setLookupMessage(errBody.message ?? "Tracking token is invalid or expired.");
        return;
      }
      const data = (await res.json()) as typeof DEMO_VIEW;
      setView(data);
    } catch {
      setLookupMessage("Commerce API is offline locally — displaying sample verified timeline.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialToken) {
      void fetchToken(initialToken);
    }
  }, [initialToken]);

  return (
    <main style={{ maxWidth: "960px", margin: "0 auto", padding: "24px 20px" }}>
      <h1 style={{ margin: "0 0 6px", fontSize: "1.625rem" }}>
        {lang === "hi" ? "अपना ड्राई फ्रूट फार्म ऑर्डर ट्रैक करें" : "Track Your Dry Fruit Farm Order"}
      </h1>
      <p style={{ margin: "0 0 18px", fontSize: "0.875rem", color: dffColors.mutedText }}>
        {lang === "hi"
          ? "जयपुर वेयरहाउस पैकिंग से लेकर Blue Dart, Delhivery, Shiprocket व Shipmozo लाइव स्कैन तक रीयल-टाइम IST ट्रैकिंग।"
          : "Branded tracking timeline displaying verified internal warehouse milestones and actual carrier scan events in IST. AWB creation alone never marks an order as shipped (V3-05)."}
      </p>

      {/* Signed Guest Token Lookup */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void fetchToken(tokenInput);
        }}
        style={{ display: "flex", gap: "8px", marginBottom: "20px", flexWrap: "wrap" }}
      >
        <input
          value={tokenInput}
          onChange={(e) => setTokenInput(e.target.value)}
          placeholder={
            lang === "hi"
              ? "ऑर्डर कन्फर्मेशन से मिला ट्रैकिंग टोकन पेस्ट करें..."
              : "Paste signed guest tracking token from your order confirmation..."
          }
          style={{
            flex: 1,
            minWidth: "260px",
            minHeight: "44px",
            padding: "8px 12px",
            borderRadius: "6px",
            border: `1px solid ${dffColors.border}`,
            backgroundColor: dffColors.white,
          }}
        />
        <button
          type="submit"
          disabled={loading}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            minHeight: "44px",
            padding: "0 18px",
            borderRadius: "6px",
            border: "none",
            backgroundColor: dffColors.brandNavy,
            color: dffColors.white,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          <Search size={16} />{" "}
          {loading
            ? lang === "hi"
              ? "जाँच हो रही है..."
              : "Checking..."
            : lang === "hi"
              ? "ट्रैकिंग देखें"
              : "Lookup Tracking"}
        </button>
      </form>

      {lookupMessage && (
        <div
          role="alert"
          style={{
            marginBottom: "16px",
            padding: "12px",
            borderRadius: "6px",
            backgroundColor: "#FFFBEB",
            border: "1px solid #D97706",
            color: "#92400E",
            fontSize: "0.875rem",
          }}
        >
          {lookupMessage}
        </div>
      )}

      <div style={{ marginBottom: "14px", fontSize: "0.875rem", color: dffColors.mutedText }}>
        Order: <strong>{view.order_id}</strong> • Destination Region:{" "}
        <strong>{view.recipient_city_state}</strong> • Parcels: <strong>{view.parcels.length}</strong>{" "}
        (Full street address &amp; phone redacted on guest view)
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        {view.parcels.map((parcel, idx) => {
          const isException = ["ndr", "rto", "exception", "lost", "damaged"].includes(
            parcel.current_status,
          );
          const syncAgeHours =
            (Date.now() - Date.parse(parcel.last_synced_at)) / (60 * 60 * 1000);
          const isStale = Number.isFinite(syncAgeHours) && syncAgeHours > 24;

          return (
            <section
              key={parcel.parcel_id}
              style={{
                backgroundColor: dffColors.white,
                border: `1px solid ${isException ? "#D97706" : dffColors.border}`,
                borderRadius: "8px",
                padding: "24px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  gap: "12px",
                  paddingBottom: "16px",
                  borderBottom: `1px solid ${dffColors.border}`,
                }}
              >
                <div>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontWeight: 700, fontSize: "1.0625rem" }}>
                    <Truck size={18} color={dffColors.brandNavy} />
                    Parcel {idx + 1} of {view.parcels.length} ({parcel.parcel_id})
                  </div>
                  <div style={{ fontSize: "0.875rem", color: dffColors.mutedText, marginTop: "4px" }}>
                    Carrier: {parcel.carrier_name} • AWB: <code>{parcel.awb_number}</code>
                    {parcel.estimated_delivery_date
                      ? ` • Estimated Delivery: ${parcel.estimated_delivery_date}`
                      : ""}
                  </div>
                </div>
                <div style={{ textAlign: "right", fontSize: "0.8125rem" }}>
                  <div
                    style={{
                      fontWeight: 700,
                      color: isException ? "#B45309" : dffColors.sage,
                      textTransform: "uppercase",
                    }}
                  >
                    Status:{" "}
                    {parcel.awb_number === "PENDING"
                      ? "Packing at Jaipur HQ (Awaiting AWB)"
                      : parcel.current_status.replace(/_/g, " ")}
                  </div>
                  <div style={{ color: dffColors.mutedText, display: "inline-flex", alignItems: "center", gap: "4px", marginTop: "4px" }}>
                    <Clock size={14} /> Synced {formatUtcToIst(parcel.last_synced_at)}
                    {isStale ? " (Stale — Reconciling)" : ""}
                  </div>
                </div>
              </div>

              {/* 5-Step Live Milestone Progress Bar */}
              {(() => {
                const steps = [
                  { key: "confirmed", label: "Order Confirmed" },
                  { key: "awb_assigned", label: "Packed & AWB" },
                  { key: "picked_up", label: "Picked Up" },
                  { key: "in_transit", label: "In Transit" },
                  { key: "delivered", label: "Delivered" },
                ];
                const rank =
                  parcel.awb_number === "PENDING"
                    ? 0
                    : parcel.current_status === "delivered"
                      ? 4
                      : parcel.current_status === "out_for_delivery" || parcel.current_status === "in_transit"
                        ? 3
                        : parcel.current_status === "picked_up"
                          ? 2
                          : 1;
                return (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
                      gap: "6px",
                      marginTop: "14px",
                      padding: "10px 12px",
                      borderRadius: "6px",
                      backgroundColor: dffColors.ivory,
                      border: `1px solid ${dffColors.border}`,
                    }}
                  >
                    {steps.map((s, sIdx) => {
                      const done = sIdx <= rank;
                      return (
                        <div key={s.key} style={{ textAlign: "center", fontSize: "0.7rem" }}>
                          <div
                            style={{
                              height: "6px",
                              borderRadius: "999px",
                              marginBottom: "6px",
                              backgroundColor: done ? dffColors.sage : dffColors.border,
                            }}
                          />
                          <span style={{ fontWeight: done ? 700 : 500, color: done ? dffColors.brandNavy : dffColors.mutedText }}>
                            {s.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}

              {(isException || parcel.exception_resolution_note) && (
                <div
                  style={{
                    marginTop: "14px",
                    padding: "12px",
                    borderRadius: "6px",
                    backgroundColor: "#FFFBEB",
                    border: "1px solid #D97706",
                    color: "#92400E",
                    fontSize: "0.875rem",
                    display: "flex",
                    gap: "8px",
                    alignItems: "flex-start",
                  }}
                >
                  <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: "2px" }} />
                  <div>
                    <strong>Carrier Exception / NDR Update:</strong>{" "}
                    {parcel.exception_resolution_note ??
                      "Our dispatch desk is coordinating with the carrier. Need urgent assistance?"}{" "}
                    <Link href="/account" style={{ textDecoration: "underline", fontWeight: 700 }}>
                      Open Support Ticket
                    </Link>
                  </div>
                </div>
              )}

              {parcel.events.length === 0 ? (
                <p style={{ marginTop: "16px", fontSize: "0.875rem", color: dffColors.mutedText }}>
                  Order confirmed — awaiting warehouse packing, QC, and carrier handover scan.
                </p>
              ) : (
                <ol style={{ listStyle: "none", padding: "16px 0 0", margin: 0, display: "flex", flexDirection: "column", gap: "14px" }}>
                  {[...parcel.events].reverse().map((ev) => (
                    <li key={ev.provider_event_key} style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                      <CheckCircle2 size={18} color={dffColors.sage} style={{ flexShrink: 0, marginTop: "2px" }} />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: "0.9375rem" }}>{ev.description}</div>
                        <div style={{ fontSize: "0.8125rem", color: dffColors.mutedText }}>
                          {formatUtcToIst(ev.occurred_at)} • {ev.status.replace(/_/g, " ")}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              )}

              <div
                style={{
                  marginTop: "20px",
                  padding: "12px",
                  borderRadius: "6px",
                  backgroundColor: dffColors.ivory,
                  border: `1px solid ${dffColors.border}`,
                  fontSize: "0.8125rem",
                  color: dffColors.mutedText,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "8px",
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                  <PackageCheck size={16} color={dffColors.brandNavy} />
                  Public tracking links redact full street address and phone numbers. GST invoice
                  download requires verified OTP login.
                </span>
                <Link href="/account" style={{ fontWeight: 600, color: dffColors.brandNavy, textDecoration: "underline" }}>
                  My Account &amp; Support
                </Link>
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}

export default function BrandedTrackingPage() {
  return (
    <StorefrontShell>
      <Suspense fallback={<main style={{ padding: "24px" }}>Loading tracking...</main>}>
        <TrackingLookupInner />
      </Suspense>
    </StorefrontShell>
  );
}
