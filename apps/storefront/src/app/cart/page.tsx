"use client";

import Link from "next/link";
import { useState } from "react";
import { Minus, Plus, Tag, Trash2 } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { formatPaiseToInr } from "@dff/validation";
import { StorefrontShell } from "@/components/StorefrontShell";
import { useCart } from "@/components/CartContext";

export default function CartPage() {
  const { cart, totals, couponError, updateQuantity, applyCoupon } = useCart();
  const [couponInput, setCouponInput] = useState("");

  return (
    <StorefrontShell>
      <main style={{ maxWidth: "1120px", margin: "0 auto", padding: "24px 20px" }}>
        <h1 style={{ margin: "0 0 6px", fontSize: "1.625rem" }}>Your Cart ({totals.itemCount})</h1>
        <p style={{ margin: "0 0 24px", fontSize: "0.875rem", color: dffColors.mutedText }}>
          No PIN code required here. Delivery serviceability, ETA, and exact shipping fees verify
          automatically at checkout (T01).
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
              {cart.lines.map((line) => (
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
                    gap: "12px",
                  }}
                >
                  <div>
                    <Link href={`/products/${line.productSlug}`} style={{ fontWeight: 700 }}>
                      {line.productName}
                    </Link>
                    <div style={{ fontSize: "0.8125rem", color: dffColors.mutedText }}>
                      Pack: {line.packLabel} • SKU: {line.sku} • {formatPaiseToInr(line.unitPricePaise)} each
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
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
              ))}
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
              <div style={{ display: "flex", gap: "8px", marginBottom: "12px" }}>
                <input
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  placeholder="WELCOME10 or FESTIVE150"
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
                Proceed to Checkout
              </Link>
            </aside>
          </div>
        )}
      </main>
    </StorefrontShell>
  );
}
