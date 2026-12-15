"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Loader2, Lock, RefreshCw, XCircle } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { IndianPhoneSchema, IndianPinSchema, formatPaiseToInr } from "@dff/validation";
import type { ServiceabilityStatus } from "@dff/contracts";
import { StorefrontShell } from "@/components/StorefrontShell";
import { useCart } from "@/components/CartContext";

interface QuoteSimulationResult {
  status: ServiceabilityStatus;
  etaRange: string | null;
  shippingPaise: number;
  codAllowed: boolean;
  codFeePaise: number;
  policyVersion: number;
  message: string;
}

/**
 * Simulates POST /v1/checkout/quote for Phase 1 UX verification:
 * - 302099: Unserviceable (excluded PIN — T03)
 * - 999999: Provider API timeout / unknown state (T04)
 * - Any other valid 6-digit PIN (e.g. 302001 Jaipur, 400001 Mumbai): Serviceable (T02)
 */
function simulateCheckoutQuote(
  pin: string,
  subtotalPaise: number,
  paymentPref: "prepaid" | "cod",
): Promise<QuoteSimulationResult> {
  return new Promise((resolve) => {
    setTimeout(() => {
      if (pin === "302099") {
        resolve({
          status: "unserviceable",
          etaRange: null,
          shippingPaise: 0,
          codAllowed: false,
          codFeePaise: 0,
          policyVersion: 3,
          message:
            "No enabled DFF courier currently services PIN 302099. Your cart is preserved — try another delivery address.",
        });
        return;
      }

      if (pin === "999999") {
        resolve({
          status: "unknown",
          etaRange: null,
          shippingPaise: 0,
          codAllowed: false,
          codFeePaise: 0,
          policyVersion: 3,
          message:
            "Unable to verify delivery serviceability right now due to a carrier timeout. Payment is paused safely — please retry.",
        });
        return;
      }

      const freeShipping = subtotalPaise >= 99900;
      const shippingPaise = freeShipping ? 0 : 6500;
      const codAllowed = !pin.startsWith("7"); // Illustrative regional COD policy rule
      const codFeePaise = paymentPref === "cod" && codAllowed ? 4000 : 0;

      resolve({
        status: "serviceable",
        etaRange: pin.startsWith("302") ? "1–2 business days (Jaipur Hub)" : "3–5 business days",
        shippingPaise,
        codAllowed,
        codFeePaise,
        policyVersion: 3,
        message: freeShipping
          ? "Serviceable via enabled DFF courier • Free shipping unlocked (₹999+)"
          : "Serviceable via enabled DFF courier",
      });
    }, 350);
  });
}

export default function CheckoutPage() {
  const { cart, totals } = useCart();
  const [checkoutMode, setCheckoutMode] = useState<"guest" | "otp">("guest");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pinCode, setPinCode] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [line1, setLine1] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"prepaid" | "cod">("prepaid");

  const [checkingQuote, setCheckingQuote] = useState(false);
  const [quote, setQuote] = useState<QuoteSimulationResult | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);

  // Monotonic request ID ensures stale in-flight quote responses are discarded (T04)
  const latestRequestId = useRef(0);

  useEffect(() => {
    const parsedPin = IndianPinSchema.safeParse(pinCode);
    if (!parsedPin.success || cart.lines.length === 0) {
      setQuote(null);
      setCheckingQuote(false);
      return;
    }

    const reqId = ++latestRequestId.current;
    setCheckingQuote(true);

    const timer = setTimeout(() => {
      void simulateCheckoutQuote(parsedPin.data, totals.estimatedTotalPaise, paymentMethod).then(
        (res) => {
          if (reqId !== latestRequestId.current) return; // Discard stale response
          setQuote(res);
          setCheckingQuote(false);
          if (res.status === "serviceable" && !res.codAllowed && paymentMethod === "cod") {
            setPaymentMethod("prepaid");
          }
        },
      );
    }, 250);

    return () => clearTimeout(timer);
  }, [pinCode, totals.estimatedTotalPaise, paymentMethod, cart.lines.length, retryCounter]);

  const phoneValid = IndianPhoneSchema.safeParse(phone).success;
  const canPay =
    cart.lines.length > 0 &&
    !checkingQuote &&
    quote?.status === "serviceable" &&
    name.trim().length >= 2 &&
    phoneValid &&
    line1.trim().length >= 3;

  const finalTotalPaise =
    totals.estimatedTotalPaise + (quote?.status === "serviceable" ? quote.shippingPaise + quote.codFeePaise : 0);

  return (
    <StorefrontShell>
      <main style={{ maxWidth: "1120px", margin: "0 auto", padding: "24px 20px" }}>
        <h1 style={{ margin: "0 0 6px", fontSize: "1.625rem" }}>Checkout</h1>
        <p style={{ margin: "0 0 24px", fontSize: "0.875rem", color: dffColors.mutedText }}>
          Guest checkout is always available. Entering a valid 6-digit PIN automatically checks
          serviceability — no separate Check button (ADR-0002). Test PINs: <code>302001</code>{" "}
          (serviceable), <code>302099</code> (unserviceable), <code>999999</code> (API timeout).
        </p>

        {cart.lines.length === 0 ? (
          <div
            style={{
              backgroundColor: dffColors.white,
              border: `1px solid ${dffColors.border}`,
              borderRadius: "8px",
              padding: "32px",
              textAlign: "center",
            }}
          >
            <p style={{ margin: "0 0 12px" }}>Your cart is empty. Add packs before checking out.</p>
            <Link
              href="/"
              style={{
                display: "inline-flex",
                alignItems: "center",
                minHeight: "44px",
                padding: "0 18px",
                borderRadius: "6px",
                backgroundColor: dffColors.brandNavy,
                color: dffColors.white,
                fontWeight: 600,
              }}
            >
              Browse Storefront
            </Link>
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
              gap: "24px",
              alignItems: "start",
            }}
          >
            {/* Left Column: Identity + Address + Auto PIN Serviceability */}
            <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
              {/* Guest vs Optional OTP */}
              <section
                style={{
                  backgroundColor: dffColors.white,
                  border: `1px solid ${dffColors.border}`,
                  borderRadius: "8px",
                  padding: "20px",
                }}
              >
                <h2 style={{ margin: "0 0 12px", fontSize: "1.0625rem" }}>1. Contact</h2>
                <div style={{ display: "flex", gap: "10px", marginBottom: "14px" }}>
                  <button
                    type="button"
                    onClick={() => setCheckoutMode("guest")}
                    style={{
                      flex: 1,
                      minHeight: "44px",
                      borderRadius: "6px",
                      border:
                        checkoutMode === "guest"
                          ? `2px solid ${dffColors.brandNavy}`
                          : `1px solid ${dffColors.border}`,
                      backgroundColor:
                        checkoutMode === "guest" ? dffColors.champagne : dffColors.white,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Guest Checkout
                  </button>
                  <button
                    type="button"
                    onClick={() => setCheckoutMode("otp")}
                    style={{
                      flex: 1,
                      minHeight: "44px",
                      borderRadius: "6px",
                      border:
                        checkoutMode === "otp"
                          ? `2px solid ${dffColors.brandNavy}`
                          : `1px solid ${dffColors.border}`,
                      backgroundColor:
                        checkoutMode === "otp" ? dffColors.champagne : dffColors.white,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Mobile / Email OTP (Optional)
                  </button>
                </div>
                <p style={{ margin: 0, fontSize: "0.8125rem", color: dffColors.mutedText }}>
                  {checkoutMode === "guest"
                    ? "No account required. We collect only contact details needed for order & parcel updates."
                    : "3-minute single-use OTP via MSG91 or email (Phase 3 integration)."}
                </p>
              </section>

              {/* Shipping Address with Automatic PIN Verification */}
              <section
                style={{
                  backgroundColor: dffColors.white,
                  border: `1px solid ${dffColors.border}`,
                  borderRadius: "8px",
                  padding: "20px",
                }}
              >
                <h2 style={{ margin: "0 0 14px", fontSize: "1.0625rem" }}>
                  2. Delivery Address &amp; Automatic PIN Verification
                </h2>

                <div style={{ display: "grid", gap: "12px" }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                    <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.8125rem", fontWeight: 600 }}>
                      Full Name
                      <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Aarav Sharma"
                        style={{ minHeight: "44px", padding: "8px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
                      />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.8125rem", fontWeight: 600 }}>
                      10-Digit Mobile
                      <input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                        placeholder="9829012345"
                        style={{ minHeight: "44px", padding: "8px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
                      />
                    </label>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "12px" }}>
                    <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.8125rem", fontWeight: 600 }}>
                      6-Digit PIN Code
                      <input
                        value={pinCode}
                        onChange={(e) => setPinCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        placeholder="302001"
                        inputMode="numeric"
                        style={{ minHeight: "44px", padding: "8px 10px", borderRadius: "6px", border: `1.5px solid ${dffColors.brandNavy}` }}
                      />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.8125rem", fontWeight: 600 }}>
                      City
                      <input
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Jaipur"
                        style={{ minHeight: "44px", padding: "8px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
                      />
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.8125rem", fontWeight: 600 }}>
                      State
                      <input
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        placeholder="Rajasthan"
                        style={{ minHeight: "44px", padding: "8px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
                      />
                    </label>
                  </div>

                  <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.8125rem", fontWeight: 600 }}>
                    House / Flat / Street Address
                    <input
                      value={line1}
                      onChange={(e) => setLine1(e.target.value)}
                      placeholder="42 MI Road, Near Panch Batti"
                      style={{ minHeight: "44px", padding: "8px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
                    />
                  </label>
                </div>

                {/* Live Serviceability Status Banner */}
                <div style={{ marginTop: "14px" }} aria-live="polite">
                  {checkingQuote && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        padding: "12px",
                        borderRadius: "6px",
                        backgroundColor: dffColors.ivory,
                        border: `1px solid ${dffColors.border}`,
                        fontSize: "0.875rem",
                      }}
                    >
                      <Loader2 size={16} /> Checking enabled courier serviceability for {pinCode}...
                    </div>
                  )}

                  {!checkingQuote && quote?.status === "serviceable" && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: "10px",
                        padding: "12px",
                        borderRadius: "6px",
                        backgroundColor: "#EEF5EF",
                        border: `1px solid ${dffColors.sage}`,
                        fontSize: "0.875rem",
                      }}
                    >
                      <CheckCircle2 size={18} color={dffColors.sage} style={{ flexShrink: 0, marginTop: "2px" }} />
                      <div>
                        <strong>{quote.message}</strong>
                        <div style={{ color: dffColors.deepNavy, marginTop: "2px" }}>
                          Estimated Delivery: {quote.etaRange} • Policy v{quote.policyVersion} •{" "}
                          {quote.codAllowed ? "Prepaid & COD eligible" : "Prepaid only"}
                        </div>
                      </div>
                    </div>
                  )}

                  {!checkingQuote && quote?.status === "unserviceable" && (
                    <div
                      role="alert"
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: "10px",
                        padding: "12px",
                        borderRadius: "6px",
                        backgroundColor: "#FEF2F2",
                        border: "1px solid #DC2626",
                        color: "#991B1B",
                        fontSize: "0.875rem",
                      }}
                    >
                      <XCircle size={18} style={{ flexShrink: 0, marginTop: "2px" }} />
                      <div>
                        <strong>Delivery Not Available (Payment Blocked)</strong>
                        <div>{quote.message}</div>
                      </div>
                    </div>
                  )}

                  {!checkingQuote && quote?.status === "unknown" && (
                    <div
                      role="alert"
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        justifyContent: "space-between",
                        gap: "10px",
                        padding: "12px",
                        borderRadius: "6px",
                        backgroundColor: "#FFFBEB",
                        border: "1px solid #D97706",
                        color: "#92400E",
                        fontSize: "0.875rem",
                      }}
                    >
                      <div style={{ display: "flex", gap: "10px" }}>
                        <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: "2px" }} />
                        <div>
                          <strong>Serviceability Unknown (Payment Paused)</strong>
                          <div>{quote.message}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRetryCounter((c) => c + 1)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          minHeight: "36px",
                          padding: "0 12px",
                          borderRadius: "6px",
                          border: "1px solid #D97706",
                          backgroundColor: dffColors.white,
                          color: "#92400E",
                          fontWeight: 600,
                          cursor: "pointer",
                          flexShrink: 0,
                        }}
                      >
                        <RefreshCw size={14} /> Retry
                      </button>
                    </div>
                  )}
                </div>
              </section>

              {/* Payment Method */}
              <section
                style={{
                  backgroundColor: dffColors.white,
                  border: `1px solid ${dffColors.border}`,
                  borderRadius: "8px",
                  padding: "20px",
                }}
              >
                <h2 style={{ margin: "0 0 12px", fontSize: "1.0625rem" }}>3. Payment Method</h2>
                <div style={{ display: "flex", gap: "10px" }}>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("prepaid")}
                    style={{
                      flex: 1,
                      minHeight: "44px",
                      borderRadius: "6px",
                      border:
                        paymentMethod === "prepaid"
                          ? `2px solid ${dffColors.brandNavy}`
                          : `1px solid ${dffColors.border}`,
                      backgroundColor:
                        paymentMethod === "prepaid" ? dffColors.champagne : dffColors.white,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Razorpay (UPI / Card / NetBanking)
                  </button>
                  <button
                    type="button"
                    disabled={quote?.status === "serviceable" && !quote.codAllowed}
                    onClick={() => setPaymentMethod("cod")}
                    style={{
                      flex: 1,
                      minHeight: "44px",
                      borderRadius: "6px",
                      border:
                        paymentMethod === "cod"
                          ? `2px solid ${dffColors.brandNavy}`
                          : `1px solid ${dffColors.border}`,
                      backgroundColor:
                        paymentMethod === "cod" ? dffColors.champagne : dffColors.white,
                      fontWeight: 600,
                      cursor:
                        quote?.status === "serviceable" && !quote.codAllowed
                          ? "not-allowed"
                          : "pointer",
                    }}
                  >
                    Cash on Delivery (+₹40)
                  </button>
                </div>
              </section>
            </div>

            {/* Right Column: Order Summary & Guarded Pay Button */}
            <aside
              style={{
                backgroundColor: dffColors.white,
                border: `1px solid ${dffColors.border}`,
                borderRadius: "8px",
                padding: "20px",
              }}
            >
              <h2 style={{ margin: "0 0 14px", fontSize: "1.0625rem" }}>
                Order Summary ({totals.itemCount} items • {totals.grossWeightG}g gross)
              </h2>

              <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "0.875rem", marginBottom: "16px" }}>
                {cart.lines.map((line) => (
                  <div key={line.variantId} style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>
                      {line.productName} ({line.packLabel}) × {line.quantity}
                    </span>
                    <strong>{formatPaiseToInr(line.unitPricePaise * line.quantity)}</strong>
                  </div>
                ))}
              </div>

              <div style={{ borderTop: `1px solid ${dffColors.border}`, paddingTop: "12px", display: "flex", flexDirection: "column", gap: "6px", fontSize: "0.875rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Subtotal</span>
                  <span>{formatPaiseToInr(totals.subtotalPaise)}</span>
                </div>
                {totals.couponDiscountPaise > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between", color: dffColors.sage }}>
                    <span>Coupon ({cart.couponCode})</span>
                    <span>–{formatPaiseToInr(totals.couponDiscountPaise)}</span>
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Shipping</span>
                  <span>
                    {quote?.status === "serviceable"
                      ? quote.shippingPaise === 0
                        ? "FREE"
                        : formatPaiseToInr(quote.shippingPaise)
                      : "Enter valid PIN"}
                  </span>
                </div>
                {quote?.status === "serviceable" && quote.codFeePaise > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>COD Handling Fee</span>
                    <span>{formatPaiseToInr(quote.codFeePaise)}</span>
                  </div>
                )}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontWeight: 700,
                    fontSize: "1.125rem",
                    borderTop: `1px solid ${dffColors.border}`,
                    paddingTop: "10px",
                    marginTop: "6px",
                  }}
                >
                  <span>Total (Incl. GST)</span>
                  <span>{formatPaiseToInr(finalTotalPaise)}</span>
                </div>
              </div>

              <button
                type="button"
                disabled={!canPay}
                style={{
                  marginTop: "16px",
                  width: "100%",
                  minHeight: "48px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: canPay ? dffColors.brandNavy : dffColors.border,
                  color: canPay ? dffColors.white : dffColors.mutedText,
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "8px",
                  cursor: canPay ? "pointer" : "not-allowed",
                }}
              >
                <Lock size={16} />
                {canPay
                  ? paymentMethod === "prepaid"
                    ? `Pay ${formatPaiseToInr(finalTotalPaise)} via Razorpay (Phase 4)`
                    : `Place COD Order (${formatPaiseToInr(finalTotalPaise)})`
                  : "Verify Address & Serviceable PIN to Continue"}
              </button>
            </aside>
          </div>
        )}
      </main>
    </StorefrontShell>
  );
}
