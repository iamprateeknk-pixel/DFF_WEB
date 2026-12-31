"use client";

import Link from "next/link";
import { useState } from "react";
import { Heart, Minus, Plus, Sparkles, Tag, Trash2 } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { formatPaiseToInr } from "@dff/validation";
import { StorefrontShell } from "@/components/StorefrontShell";
import { useCart } from "@/components/CartContext";
import { useLanguage } from "@/components/LanguageContext";
import { SYNTHETIC_PRODUCTS } from "@/lib/catalogue";
import { computeFreeShippingProgress } from "@/lib/trust-helpers";

const SUGGESTED_COUPONS = [
  { code: "WELCOME10", label: "10% off ₹500+ (up to ₹250)", minPaise: 50000 },
  { code: "FESTIVE150", label: "Flat ₹150 off ₹1,200+", minPaise: 120000 },
  { code: "FREESHIP", label: "Free Delivery on ₹499+", minPaise: 49900 },
];

export default function CartPage() {
  const {
    cart,
    totals,
    couponError,
    updateQuantity,
    applyCoupon,
    toggleWishlist,
    isWishlisted,
  } = useCart();
  const { lang } = useLanguage();
  const [couponInput, setCouponInput] = useState("");

  const inCartProductIds = new Set(cart.lines.map((l) => l.productId));
  const pairedSuggestions = SYNTHETIC_PRODUCTS.filter((p) => !inCartProductIds.has(p.id))
    .flatMap((p) =>
      p.variants
        .filter((v) => v.availableQty > 0)
        .slice(0, 1)
        .map((v) => ({ product: p, variant: v })),
    )
    .slice(0, 3);

  return (
    <StorefrontShell>
      <main style={{ maxWidth: "1120px", margin: "0 auto", padding: "24px 20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "8px", marginBottom: "6px" }}>
          <h1 style={{ margin: 0, fontSize: "1.625rem" }}>
            {lang === "hi" ? `आपका कार्ट (${totals.itemCount})` : `Your Cart (${totals.itemCount})`}
          </h1>
          {totals.grossWeightG > 0 && (
            <span style={{ fontSize: "0.8125rem", color: dffColors.mutedText }}>
              {lang === "hi" ? "पार्सल कुल वज़न:" : "Parcel Gross Weight:"}{" "}
              <strong>{totals.grossWeightG} g</strong>
            </span>
          )}
        </div>
        <p style={{ margin: "0 0 24px", fontSize: "0.875rem", color: dffColors.mutedText }}>
          {lang === "hi"
            ? "यहाँ पिन कोड की आवश्यकता नहीं है। चेकआउट पर डिलीवरी, ETA और सटीक शिपिंग शुल्क स्वतः सत्यापित होते हैं।"
            : "No PIN code required here. Delivery serviceability, ETA, and exact shipping fees verify automatically at checkout (T01)."}
        </p>

        {cart.lines.length === 0 ? (
          <div
            style={{
              backgroundColor: dffColors.white,
              border: `1px solid ${dffColors.border}`,
              borderRadius: "8px",
              padding: "36px",
              textAlign: "center",
            }}
          >
            <p style={{ margin: "0 0 14px" }}>Your shopping cart is empty.</p>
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
              Continue Shopping
            </Link>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "24px", alignItems: "start" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {cart.lines.map((line) => {
                const wishlisted = isWishlisted(line.variantId);
                const lineTotal = line.unitPricePaise * line.quantity;
                const lineMrp = line.mrpPaise * line.quantity;
                return (
                  <div
                    key={line.variantId}
                    style={{
                      backgroundColor: dffColors.white,
                      border: `1px solid ${dffColors.border}`,
                      borderRadius: "8px",
                      padding: "16px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "12px",
                    }}
                  >
                    <div style={{ flex: "1 1 200px" }}>
                      <Link href={`/products/${line.productSlug}`} style={{ fontWeight: 700 }}>
                        {line.productName}
                      </Link>
                      <div style={{ fontSize: "0.8125rem", color: dffColors.mutedText }}>
                        Pack: {line.packLabel} (Net {line.netWeightG}g) • SKU: {line.sku} •{" "}
                        {formatPaiseToInr(line.unitPricePaise)} each
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!wishlisted) toggleWishlist(line.variantId);
                          updateQuantity(line, 0);
                        }}
                        style={{
                          marginTop: "6px",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          border: "none",
                          background: "transparent",
                          padding: 0,
                          fontSize: "0.75rem",
                          color: dffColors.brandNavy,
                          textDecoration: "underline",
                          cursor: "pointer",
                        }}
                      >
                        <Heart size={12} /> Save for Later (Move to Wishlist)
                      </button>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontWeight: 700, fontSize: "0.9375rem" }}>
                          {formatPaiseToInr(lineTotal)}
                        </div>
                        {lineMrp > lineTotal && (
                          <div style={{ fontSize: "0.75rem", color: dffColors.mutedText, textDecoration: "line-through" }}>
                            {formatPaiseToInr(lineMrp)}
                          </div>
                        )}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <button
                          type="button"
                          onClick={() => updateQuantity(line, line.quantity - 1)}
                          aria-label="Decrease quantity"
                          style={{ minWidth: "36px", minHeight: "36px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, background: dffColors.ivory, cursor: "pointer" }}
                        >
                          <Minus size={14} />
                        </button>
                        <strong>{line.quantity}</strong>
                        <button
                          type="button"
                          onClick={() => updateQuantity(line, line.quantity + 1)}
                          aria-label="Increase quantity"
                          style={{ minWidth: "36px", minHeight: "36px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, background: dffColors.ivory, cursor: "pointer" }}
                        >
                          <Plus size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateQuantity(line, 0)}
                          aria-label="Remove item"
                          style={{ border: "none", background: "transparent", color: dffColors.mutedText, cursor: "pointer" }}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* 1-Click Frequently Paired Packs to Unlock Free Shipping */}
              {pairedSuggestions.length > 0 && (
                <section
                  style={{
                    marginTop: "8px",
                    backgroundColor: dffColors.white,
                    border: `1px solid ${dffColors.border}`,
                    borderRadius: "8px",
                    padding: "16px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 700, fontSize: "0.9375rem", marginBottom: "10px" }}>
                    <Sparkles size={16} color={dffColors.brandGold} />
                    Frequently Paired Packs (1-Click Add)
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px" }}>
                    {pairedSuggestions.map(({ product, variant }) => (
                      <div
                        key={variant.id}
                        style={{
                          padding: "10px",
                          borderRadius: "6px",
                          backgroundColor: dffColors.ivory,
                          border: `1px solid ${dffColors.border}`,
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "space-between",
                          gap: "8px",
                        }}
                      >
                        <div>
                          <Link href={`/products/${product.slug}`} style={{ fontWeight: 700, fontSize: "0.8125rem" }}>
                            {product.name}
                          </Link>
                          <div style={{ fontSize: "0.75rem", color: dffColors.mutedText }}>
                            {variant.label} • {formatPaiseToInr(variant.pricePaise)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateQuantity(
                              {
                                productId: product.id,
                                productSlug: product.slug,
                                productName: product.name,
                                variantId: variant.id,
                                sku: variant.sku,
                                packLabel: variant.label,
                                netWeightG: variant.netWeightG,
                                grossWeightG: variant.grossWeightG,
                                mrpPaise: variant.mrpPaise,
                                unitPricePaise: variant.pricePaise,
                              },
                              1,
                            )
                          }
                          style={{
                            minHeight: "34px",
                            borderRadius: "6px",
                            border: `1px solid ${dffColors.brandNavy}`,
                            backgroundColor: dffColors.white,
                            color: dffColors.brandNavy,
                            fontWeight: 700,
                            fontSize: "0.75rem",
                            cursor: "pointer",
                          }}
                        >
                          + Add {variant.label}
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>

            <aside
              style={{
                backgroundColor: dffColors.white,
                border: `1px solid ${dffColors.border}`,
                borderRadius: "8px",
                padding: "20px",
              }}
            >
              <h2 style={{ margin: "0 0 12px", fontSize: "1.0625rem" }}>Estimated Summary</h2>

              {/* Suggested Eligible Coupons (V1.3 Sec 04 & V3 Sec 25) */}
              <div style={{ marginBottom: "12px" }}>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, color: dffColors.mutedText, marginBottom: "6px" }}>
                  Suggested Offers:
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {SUGGESTED_COUPONS.map((c) => {
                    const eligible = totals.subtotalPaise >= c.minPaise;
                    const active = cart.couponCode === c.code;
                    return (
                      <button
                        key={c.code}
                        type="button"
                        disabled={!eligible}
                        onClick={() => applyCoupon(active ? "" : c.code)}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "8px 10px",
                          borderRadius: "6px",
                          border: active
                            ? `1.5px solid ${dffColors.sage}`
                            : `1px solid ${dffColors.border}`,
                          backgroundColor: active
                            ? "#EEF5EF"
                            : eligible
                              ? dffColors.ivory
                              : dffColors.white,
                          opacity: eligible ? 1 : 0.6,
                          fontSize: "0.8125rem",
                          cursor: eligible ? "pointer" : "not-allowed",
                          textAlign: "left",
                        }}
                      >
                        <span>
                          <strong>{c.code}</strong> — {c.label}
                        </span>
                        <span style={{ fontWeight: 700, color: active ? dffColors.sage : dffColors.brandNavy }}>
                          {active ? "Remove" : eligible ? "Apply" : "Locked"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: "flex", gap: "8px", marginBottom: "12px" }}>
                <input
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  placeholder="Enter coupon code"
                  style={{ flex: 1, minHeight: "40px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
                />
                <button
                  type="button"
                  onClick={() => applyCoupon(couponInput)}
                  style={{ display: "inline-flex", alignItems: "center", gap: "6px", minHeight: "40px", padding: "0 14px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}
                >
                  <Tag size={14} /> Apply
                </button>
              </div>
              {couponError && <p style={{ color: "#B91C1C", fontSize: "0.8125rem", margin: "0 0 10px" }}>{couponError}</p>}

              {/* Free-Shipping Progress Bar */}
              {(() => {
                const freeShip = computeFreeShippingProgress(totals.subtotalPaise);
                return (
                  <div style={{ marginBottom: "14px", padding: "10px 12px", borderRadius: "6px", backgroundColor: freeShip.unlocked || totals.freeShippingCoupon ? "#EEF5EF" : dffColors.ivory, border: `1px solid ${freeShip.unlocked || totals.freeShippingCoupon ? dffColors.sage : dffColors.border}` }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", fontWeight: 700, marginBottom: "5px", color: freeShip.unlocked || totals.freeShippingCoupon ? dffColors.sage : dffColors.brandNavy }}>
                      <span>
                        {freeShip.unlocked || totals.freeShippingCoupon
                          ? "FREE Shipping Unlocked on your order!"
                          : `Add ${formatPaiseToInr(freeShip.remainingPaise)} more for FREE Delivery`}
                      </span>
                      <span>{totals.freeShippingCoupon ? "100%" : `${freeShip.percent}%`}</span>
                    </div>
                    <div style={{ height: "6px", borderRadius: "999px", backgroundColor: dffColors.border, overflow: "hidden" }}>
                      <div
                        style={{
                          width: `${totals.freeShippingCoupon ? 100 : freeShip.percent}%`,
                          height: "100%",
                          backgroundColor: freeShip.unlocked || totals.freeShippingCoupon ? dffColors.sage : dffColors.brandGold,
                          transition: "width 0.25s ease",
                        }}
                      />
                    </div>
                  </div>
                );
              })()}

              <div style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "0.875rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Subtotal</span>
                  <span>{formatPaiseToInr(totals.subtotalPaise)}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", color: dffColors.sage }}>
                  <span>MRP Savings</span>
                  <span>–{formatPaiseToInr(totals.mrpSavingsPaise)}</span>
                </div>
                {totals.couponDiscountPaise > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between", color: dffColors.sage }}>
                    <span>Coupon ({cart.couponCode})</span>
                    <span>–{formatPaiseToInr(totals.couponDiscountPaise)}</span>
                  </div>
                )}
                {totals.freeShippingCoupon && (
                  <div style={{ display: "flex", justifyContent: "space-between", color: dffColors.sage }}>
                    <span>Coupon ({cart.couponCode})</span>
                    <span>Free Shipping at Checkout</span>
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: "1.125rem", borderTop: `1px solid ${dffColors.border}`, paddingTop: "10px", marginTop: "6px" }}>
                  <span>Estimated Total</span>
                  <span>{formatPaiseToInr(totals.estimatedTotalPaise)}</span>
                </div>
              </div>

              <Link
                href="/checkout"
                style={{
                  marginTop: "16px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  minHeight: "44px",
                  borderRadius: "6px",
                  backgroundColor: dffColors.brandNavy,
                  color: dffColors.white,
                  fontWeight: 700,
                }}
              >
                {lang === "hi" ? "चेकआउट पर आगे बढ़ें" : "Proceed to Checkout"}
              </Link>
              <p style={{ margin: "10px 0 0", fontSize: "0.75rem", color: dffColors.mutedText, textAlign: "center" }}>
                Secured by Razorpay (GPay, PhonePe, Paytm, Cards) &amp; COD • 48-hr freshness replacement guarantee.
              </p>
            </aside>
          </div>
        )}
      </main>
    </StorefrontShell>
  );
}
