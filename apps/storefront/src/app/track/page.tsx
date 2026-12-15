"use client";

import { CheckCircle2, Clock, PackageCheck, Truck } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { StorefrontShell } from "@/components/StorefrontShell";

const DEMO_PARCELS = [
  {
    parcelId: "PCL-2026-00412-A",
    carrier: "Delhivery Surface (Enabled DFF Policy v3)",
    awb: "DLV9845120341",
    eta: "Estimated Delivery: 18 Dec 2026 (not a guarantee)",
    lastSynced: "Synced 15 Dec 2026, 17:40 IST",
    events: [
      { time: "15 Dec 2026, 17:20 IST", title: "In Transit — Jaipur Hub", source: "Carrier Verified", done: true },
      { time: "15 Dec 2026, 14:05 IST", title: "Handed Over to Carrier (Manifest #MNF-118)", source: "Warehouse Scan", done: true },
      { time: "15 Dec 2026, 11:30 IST", title: "Quality Check Passed & Sealed", source: "DFF QC Station", done: true },
      { time: "15 Dec 2026, 10:12 IST", title: "Payment Verified & Order Confirmed", source: "Razorpay Server Verify", done: true },
    ],
  },
];

export default function BrandedTrackingPage() {
  return (
    <StorefrontShell>
      <main style={{ maxWidth: "960px", margin: "0 auto", padding: "24px 20px" }}>
        <h1 style={{ margin: "0 0 6px", fontSize: "1.625rem" }}>Track Your Dry Fruit Farm Order</h1>
        <p style={{ margin: "0 0 24px", fontSize: "0.875rem", color: dffColors.mutedText }}>
          Branded tracking timeline displaying verified internal warehouse milestones and actual
          carrier scan events only. AWB creation alone never marks an order as shipped (V3-05).
        </p>

        {DEMO_PARCELS.map((parcel) => (
          <section
            key={parcel.parcelId}
            style={{
              backgroundColor: dffColors.white,
              border: `1px solid ${dffColors.border}`,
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
                  Parcel {parcel.parcelId}
                </div>
                <div style={{ fontSize: "0.875rem", color: dffColors.mutedText, marginTop: "4px" }}>
                  Carrier: {parcel.carrier} • AWB: <code>{parcel.awb}</code>
                </div>
              </div>
              <div style={{ textAlign: "right", fontSize: "0.8125rem" }}>
                <div style={{ fontWeight: 600, color: dffColors.sage }}>{parcel.eta}</div>
                <div style={{ color: dffColors.mutedText, display: "inline-flex", alignItems: "center", gap: "4px", marginTop: "4px" }}>
                  <Clock size={14} /> {parcel.lastSynced}
                </div>
              </div>
            </div>

            <ol style={{ listStyle: "none", padding: "16px 0 0", margin: 0, display: "flex", flexDirection: "column", gap: "16px" }}>
              {parcel.events.map((ev) => (
                <li key={ev.time} style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                  <CheckCircle2 size={18} color={dffColors.sage} style={{ flexShrink: 0, marginTop: "2px" }} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: "0.9375rem" }}>{ev.title}</div>
                    <div style={{ fontSize: "0.8125rem", color: dffColors.mutedText }}>
                      {ev.time} • {ev.source}
                    </div>
                  </div>
                </li>
              ))}
            </ol>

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
                gap: "8px",
              }}
            >
              <PackageCheck size={16} color={dffColors.brandNavy} />
              Public tracking links redact full street address and phone numbers. GST invoice
              download requires verified customer login or OTP.
            </div>
          </section>
        ))}
      </main>
    </StorefrontShell>
  );
}
