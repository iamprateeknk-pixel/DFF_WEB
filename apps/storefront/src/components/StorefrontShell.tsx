"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import {
  Gift,
  Home,
  Minus,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Store,
  Tag,
  Trash2,
  Truck,
  User,
  X,
} from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { formatPaiseToInr } from "@dff/validation";
import { useCart } from "./CartContext";

interface StorefrontShellProps {
  children: ReactNode;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
}

export function StorefrontShell({
  children,
  searchQuery = "",
  onSearchChange,
}: StorefrontShellProps) {
  const { cart, totals, drawerOpen, couponError, openDrawer, closeDrawer, updateQuantity, applyCoupon } =
    useCart();
  const [couponInput, setCouponInput] = useState("");

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      {/* Announcement Bar */}
      <div
        style={{
          backgroundColor: dffColors.brandNavy,
          color: dffColors.ivory,
          textAlign: "center",
          padding: "8px 16px",
          fontSize: "0.8125rem",
        }}
      >
        Chirasvi Retail Pvt. Ltd. • Dry Fruit Farm — Transparent per-100g pricing &amp; verified
        checkout delivery (no PIN gate on browsing)
      </div>

      {/* Compact Brand Header */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 30,
          backgroundColor: dffColors.white,
          borderBottom: `1px solid ${dffColors.border}`,
        }}
      >
        <div
          style={{
            maxWidth: "1440px",
            margin: "0 auto",
            padding: "12px 20px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "14px",
          }}
        >
          <Link
            href="/"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              fontWeight: 700,
              fontSize: "1.125rem",
              letterSpacing: "0.03em",
              color: dffColors.brandNavy,
            }}
          >
            <span
              style={{
                width: "28px",
                height: "28px",
                borderRadius: "6px",
                backgroundColor: dffColors.brandNavy,
                color: dffColors.brandGold,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "0.75rem",
                fontWeight: 800,
              }}
            >
              DFF
            </span>
            DRY FRUIT FARM
          </Link>

          {/* Visible Search Bar */}
          <div style={{ flex: "1 1 280px", maxWidth: "520px", position: "relative" }}>
            <Search
              size={18}
              aria-hidden="true"
              style={{
                position: "absolute",
                left: "12px",
                top: "50%",
                transform: "translateY(-50%)",
                color: dffColors.mutedText,
              }}
            />
            <input
              type="search"
              aria-label="Search dry fruits, nuts, and Hindi or Hinglish aliases"
              value={searchQuery}
              onChange={(e) => onSearchChange?.(e.target.value)}
              placeholder="Search almonds, badam, kaju, akhrot, khajoor..."
              style={{
                width: "100%",
                minHeight: "44px",
                padding: "8px 14px 8px 38px",
                borderRadius: "6px",
                border: `1px solid ${dffColors.border}`,
                backgroundColor: dffColors.ivory,
                color: dffColors.brandNavy,
                fontSize: "0.9375rem",
              }}
            />
          </div>

          <nav
            aria-label="Storefront navigation"
            style={{ display: "flex", alignItems: "center", gap: "14px", fontSize: "0.875rem", flexWrap: "wrap" }}
          >
            <Link href="/gifting" style={{ display: "inline-flex", alignItems: "center", gap: "5px", minHeight: "44px" }}>
              <Gift size={15} aria-hidden="true" />
              Gifting
            </Link>
            <Link href="/stores" style={{ display: "inline-flex", alignItems: "center", gap: "5px", minHeight: "44px" }}>
              <Store size={15} aria-hidden="true" />
              Stores
            </Link>
            <Link href="/journal" style={{ display: "inline-flex", alignItems: "center", gap: "5px", minHeight: "44px" }}>
              Journal
            </Link>
            <Link href="/track" style={{ display: "inline-flex", alignItems: "center", gap: "5px", minHeight: "44px" }}>
              <Truck size={15} aria-hidden="true" />
              Track
            </Link>
            <Link href="/account" style={{ display: "inline-flex", alignItems: "center", gap: "5px", minHeight: "44px" }}>
              <User size={15} aria-hidden="true" />
              Account
            </Link>
            <button
              type="button"
              onClick={openDrawer}
              aria-label={`Open shopping cart with ${totals.itemCount} items`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                minHeight: "44px",
                padding: "8px 14px",
                borderRadius: "6px",
                border: "none",
                backgroundColor: dffColors.brandNavy,
                color: dffColors.white,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <ShoppingBag size={16} aria-hidden="true" />
              <span>Cart ({totals.itemCount})</span>
            </button>
          </nav>
        </div>
      </header>

      <div style={{ flex: 1 }}>{children}</div>

      {/* Verified Trust Footer */}
      <footer
        style={{
          backgroundColor: dffColors.brandNavy,
          color: dffColors.ivory,
          marginTop: "48px",
          paddingBottom: "72px",
        }}
      >
        <div
          style={{
            maxWidth: "1440px",
            margin: "0 auto",
            padding: "36px 20px",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: "24px",
            fontSize: "0.875rem",
          }}
        >
          <div>
            <strong style={{ color: dffColors.brandGold }}>Chirasvi Retail Private Limited</strong>
            <p style={{ color: dffColors.champagne, marginTop: "8px" }}>
              Dry Fruit Farm — Own-product D2C store. Honest grading, verified food disclosures,
              and GST-compliant invoicing.
            </p>
          </div>
          <div>
            <strong style={{ color: dffColors.white }}>Verified Retail Stores</strong>
            <p style={{ color: dffColors.champagne, marginTop: "8px" }}>
              Central Warehouse (Jaipur) • 4 Jaipur Stores • 2 Jodhpur Stores
            </p>
          </div>
          <div>
            <strong style={{ color: dffColors.white }}>Trust &amp; Policies</strong>
            <p style={{ color: dffColors.champagne, marginTop: "8px" }}>
              Purchase-linked reviews only • Transparent checkout fees • Branded parcel tracking
            </p>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation (V3 Section 24) */}
      <nav
        aria-label="Mobile quick navigation"
        className="dff-mobile-nav"
        style={{
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: 25,
          backgroundColor: dffColors.white,
          borderTop: `1px solid ${dffColors.border}`,
          display: "flex",
          justifyContent: "space-around",
          padding: "6px 8px",
        }}
      >
        <Link href="/" style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: "0.75rem", minWidth: "56px", padding: "4px" }}>
          <Home size={18} />
          <span>Home</span>
        </Link>
        <Link href="/#bestsellers" style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: "0.75rem", minWidth: "56px", padding: "4px" }}>
          <Store size={18} />
          <span>Shop</span>
        </Link>
        <Link href="/#gifting" style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: "0.75rem", minWidth: "56px", padding: "4px" }}>
          <Gift size={18} />
          <span>Gifting</span>
        </Link>
        <button
          type="button"
          onClick={openDrawer}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            fontSize: "0.75rem",
            minWidth: "56px",
            padding: "4px",
            background: "none",
            border: "none",
            color: dffColors.brandNavy,
            cursor: "pointer",
          }}
        >
          <ShoppingBag size={18} />
          <span>Cart ({totals.itemCount})</span>
        </button>
        <Link href="/track" style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: "0.75rem", minWidth: "56px", padding: "4px" }}>
          <User size={18} />
          <span>Track</span>
        </Link>
      </nav>

      {/* Slide-Over Cart Drawer (Zero PIN Gate — T01) */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Shopping Cart"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            backgroundColor: "rgba(2, 5, 21, 0.48)",
            display: "flex",
            justifyContent: "flex-end",
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: "420px",
              height: "100%",
              backgroundColor: dffColors.white,
              display: "flex",
              flexDirection: "column",
              borderLeft: `1px solid ${dffColors.border}`,
            }}
          >
            <div
              style={{
                padding: "16px 20px",
                borderBottom: `1px solid ${dffColors.border}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <strong style={{ fontSize: "1.0625rem" }}>Your Cart ({totals.itemCount})</strong>
              <button
                type="button"
                onClick={closeDrawer}
                aria-label="Close cart drawer"
                style={{
                  minWidth: "44px",
                  minHeight: "44px",
                  border: `1px solid ${dffColors.border}`,
                  borderRadius: "6px",
                  background: dffColors.ivory,
                  cursor: "pointer",
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ flex: 1, overflowY: "auto", padding: "16px 20px" }}>
              {cart.lines.length === 0 ? (
                <div
                  style={{
                    textAlign: "center",
                    padding: "40px 16px",
                    color: dffColors.mutedText,
                  }}
                >
                  <p>Your cart is empty.</p>
                  <p style={{ fontSize: "0.875rem" }}>
                    Add dry fruit packs from the store — shipping is calculated automatically when
                    you enter your address at checkout.
                  </p>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  {cart.lines.map((line) => (
                    <div
                      key={line.variantId}
                      style={{
                        padding: "12px",
                        borderRadius: "8px",
                        border: `1px solid ${dffColors.border}`,
                        backgroundColor: dffColors.ivory,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: "0.9375rem" }}>
                            {line.productName}
                          </div>
                          <div style={{ fontSize: "0.8125rem", color: dffColors.mutedText }}>
                            Pack: {line.packLabel} • SKU: {line.sku}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateQuantity(line, 0)}
                          aria-label={`Remove ${line.productName} ${line.packLabel}`}
                          style={{
                            border: "none",
                            background: "transparent",
                            color: dffColors.mutedText,
                            cursor: "pointer",
                          }}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>

                      <div
                        style={{
                          marginTop: "10px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                          <button
                            type="button"
                            onClick={() => updateQuantity(line, line.quantity - 1)}
                            aria-label="Decrease quantity"
                            style={{
                              minWidth: "36px",
                              minHeight: "36px",
                              borderRadius: "6px",
                              border: `1px solid ${dffColors.border}`,
                              background: dffColors.white,
                              cursor: "pointer",
                            }}
                          >
                            <Minus size={14} />
                          </button>
                          <span style={{ minWidth: "24px", textAlign: "center", fontWeight: 600 }}>
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(line, line.quantity + 1)}
                            aria-label="Increase quantity"
                            style={{
                              minWidth: "36px",
                              minHeight: "36px",
                              borderRadius: "6px",
                              border: `1px solid ${dffColors.border}`,
                              background: dffColors.white,
                              cursor: "pointer",
                            }}
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                        <div style={{ fontWeight: 700 }}>
                          {formatPaiseToInr(line.unitPricePaise * line.quantity)}
                        </div>
                      </div>
                    </div>
                  ))}

                  {/* Compact Coupon Entry */}
                  <div
                    style={{
                      padding: "12px",
                      borderRadius: "8px",
                      border: `1px solid ${dffColors.border}`,
                      backgroundColor: dffColors.white,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: "0.8125rem",
                        fontWeight: 600,
                        marginBottom: "8px",
                      }}
                    >
                      <Tag size={14} />
                      Apply Coupon (Try WELCOME10 or FESTIVE150)
                    </div>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value)}
                        placeholder="Enter coupon code"
                        style={{
                          flex: 1,
                          minHeight: "40px",
                          padding: "6px 10px",
                          borderRadius: "6px",
                          border: `1px solid ${dffColors.border}`,
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => applyCoupon(couponInput)}
                        style={{
                          minHeight: "40px",
                          padding: "0 14px",
                          borderRadius: "6px",
                          border: "none",
                          backgroundColor: dffColors.brandNavy,
                          color: dffColors.white,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        Apply
                      </button>
                    </div>
                    {cart.couponCode && (
                      <div style={{ marginTop: "6px", fontSize: "0.8125rem", color: dffColors.sage }}>
                        Applied: <strong>{cart.couponCode}</strong> (–
                        {formatPaiseToInr(totals.couponDiscountPaise)})
                      </div>
                    )}
                    {couponError && (
                      <div style={{ marginTop: "6px", fontSize: "0.8125rem", color: "#B91C1C" }}>
                        {couponError}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {cart.lines.length > 0 && (
              <div
                style={{
                  padding: "16px 20px",
                  borderTop: `1px solid ${dffColors.border}`,
                  backgroundColor: dffColors.ivory,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.875rem", marginBottom: "4px" }}>
                  <span>MRP Savings</span>
                  <span style={{ color: dffColors.sage, fontWeight: 600 }}>
                    –{formatPaiseToInr(totals.mrpSavingsPaise)}
                  </span>
                </div>
                {totals.couponDiscountPaise > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.875rem", marginBottom: "4px" }}>
                    <span>Coupon ({cart.couponCode})</span>
                    <span style={{ color: dffColors.sage, fontWeight: 600 }}>
                      –{formatPaiseToInr(totals.couponDiscountPaise)}
                    </span>
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: "1.0625rem", margin: "8px 0" }}>
                  <span>Estimated Total</span>
                  <span>{formatPaiseToInr(totals.estimatedTotalPaise)}</span>
                </div>
                <p style={{ fontSize: "0.75rem", color: dffColors.mutedText, margin: "0 0 12px" }}>
                  Shipping fee &amp; delivery ETA are verified automatically when you enter your
                  address at checkout.
                </p>
                <Link
                  href="/checkout"
                  onClick={closeDrawer}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: "100%",
                    minHeight: "44px",
                    borderRadius: "6px",
                    backgroundColor: dffColors.brandNavy,
                    color: dffColors.white,
                    fontWeight: 600,
                  }}
                >
                  Proceed to Checkout
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
