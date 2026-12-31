"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  Gift,
  Globe,
  Home,
  Minus,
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
import { computeFreeShippingProgress } from "@/lib/trust-helpers";
import { useCart } from "./CartContext";
import { useLanguage } from "./LanguageContext";

interface StorefrontShellProps {
  children: ReactNode;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
}

const SHELL_COPY = {
  en: {
    announcement:
      "Chirasvi Retail Pvt. Ltd. • Dry Fruit Farm — FREE Delivery on ₹1,499+ • Transparent per-100g pricing • Zero PIN gate",
    searchPlaceholder: "Search almonds, badam, kaju, akhrot, khajoor...",
    gifting: "Gifting",
    stores: "Stores",
    journal: "Journal",
    track: "Track",
    account: "Account",
    cart: "Cart",
  },
  hi: {
    announcement:
      "चिरस्वी रिटेल प्रा. लि. • ड्राई फ्रूट फार्म — ₹1,499+ पर मुफ़्त डिलीवरी • पारदर्शी प्रति-100 ग्राम मूल्य • कोई पिन-गेट नहीं",
    searchPlaceholder: "बादाम, काजू, अखरोट, खजूर या SKU खोजें...",
    gifting: "उपहार",
    stores: "स्टोर्स",
    journal: "जर्नल",
    track: "ट्रैक",
    account: "खाता",
    cart: "कार्ट",
  },
} as const;

export function StorefrontShell({
  children,
  searchQuery,
  onSearchChange,
}: StorefrontShellProps) {
  const router = useRouter();
  const { cart, totals, drawerOpen, couponError, openDrawer, closeDrawer, updateQuantity, applyCoupon } =
    useCart();
  const [couponInput, setCouponInput] = useState("");
  const [localSearch, setLocalSearch] = useState(searchQuery ?? "");
  const { lang, toggleLang } = useLanguage();

  const t = SHELL_COPY[lang];
  const currentSearch = onSearchChange ? (searchQuery ?? "") : localSearch;

  const handleSearchInput = (val: string) => {
    if (onSearchChange) onSearchChange(val);
    else setLocalSearch(val);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = currentSearch.trim();
    router.push(q ? `/search?q=${encodeURIComponent(q)}` : "/search");
  };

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
        {t.announcement}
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

          {/* Universal Search Bar (Works on every route via /search?q=...) */}
          <form
            onSubmit={handleSearchSubmit}
            role="search"
            style={{ flex: "1 1 260px", maxWidth: "480px", position: "relative" }}
          >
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
              value={currentSearch}
              onChange={(e) => handleSearchInput(e.target.value)}
              placeholder={t.searchPlaceholder}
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
          </form>

          <nav
            aria-label="Storefront navigation"
            style={{ display: "flex", alignItems: "center", gap: "12px", fontSize: "0.875rem", flexWrap: "wrap" }}
          >
            <Link href="/gifting" style={{ display: "inline-flex", alignItems: "center", gap: "5px", minHeight: "44px" }}>
              <Gift size={15} aria-hidden="true" />
              {t.gifting}
            </Link>
            <Link href="/stores" style={{ display: "inline-flex", alignItems: "center", gap: "5px", minHeight: "44px" }}>
              <Store size={15} aria-hidden="true" />
              {t.stores}
            </Link>
            <Link href="/journal" style={{ display: "inline-flex", alignItems: "center", gap: "5px", minHeight: "44px" }}>
              {t.journal}
            </Link>
            <Link href="/track" style={{ display: "inline-flex", alignItems: "center", gap: "5px", minHeight: "44px" }}>
              <Truck size={15} aria-hidden="true" />
              {t.track}
            </Link>
            <Link href="/account" style={{ display: "inline-flex", alignItems: "center", gap: "5px", minHeight: "44px" }}>
              <User size={15} aria-hidden="true" />
              {t.account}
            </Link>
            <button
              type="button"
              onClick={toggleLang}
              aria-label={lang === "en" ? "Switch language to Hindi" : "Switch language to English"}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                minHeight: "38px",
                padding: "4px 10px",
                borderRadius: "6px",
                border: `1px solid ${dffColors.border}`,
                backgroundColor: dffColors.ivory,
                color: dffColors.brandNavy,
                fontSize: "0.8125rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <Globe size={14} aria-hidden="true" />
              {lang === "en" ? "हिंदी" : "EN"}
            </button>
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
              <span>
                {t.cart} ({totals.itemCount})
              </span>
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
            <strong style={{ color: dffColors.brandGold }}>
              {lang === "hi" ? "चिरस्वी रिटेल प्राइवेट लिमिटेड" : "Chirasvi Retail Private Limited"}
            </strong>
            <p style={{ color: dffColors.champagne, marginTop: "8px" }}>
              {lang === "hi"
                ? "ड्राई फ्रूट फार्म — 100% शुद्ध ग्रेडेड ड्राई फ्रूट्स, पारदर्शी प्रति-100 ग्राम मूल्य और GST इनवॉइसिंग।"
                : "Dry Fruit Farm — Own-product D2C store. Honest grading, verified food disclosures, and GST-compliant invoicing."}
            </p>
          </div>
          <div>
            <strong style={{ color: dffColors.white }}>
              {lang === "hi" ? "सत्यापित रिटेल स्टोर्स" : "Verified Retail Stores"}
            </strong>
            <p style={{ color: dffColors.champagne, marginTop: "8px" }}>
              {lang === "hi"
                ? "जयपुर सेंट्रल वेयरहाउस • 4 जयपुर स्टोर्स • 2 जोधपुर स्टोर्स"
                : "Central Warehouse (Jaipur) • 4 Jaipur Stores • 2 Jodhpur Stores"}
            </p>
            <Link href="/stores" style={{ color: dffColors.brandGold, fontWeight: 600, textDecoration: "underline" }}>
              {lang === "hi" ? "स्टोर लोकेशन और ट्रस्ट सेंटर देखें →" : "View Locations & Trust Center →"}
            </Link>
          </div>
          <div>
            <strong style={{ color: dffColors.white }}>
              {lang === "hi" ? "जयपुर कस्टमर केयर डेस्क" : "Jaipur Customer Care Desk"}
            </strong>
            <p style={{ color: dffColors.champagne, marginTop: "8px", marginBottom: "6px" }}>
              {lang === "hi"
                ? "सोम–शनि, सुबह 10:00 – शाम 7:00 IST • 48-घंटे सील व फ्रेशनेस रिप्लेसमेंट गारंटी"
                : "Mon–Sat, 10:00 AM – 7:00 PM IST • 48-Hour Seal & Freshness Replacement Guarantee"}
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
              <Link href="/account" style={{ color: dffColors.brandGold, fontWeight: 600, textDecoration: "underline" }}>
                Order Support Ticket
              </Link>
              <Link href="/gifting" style={{ color: dffColors.champagne, textDecoration: "underline" }}>
                Bulk / Corporate Desk
              </Link>
            </div>
          </div>
          <div>
            <strong style={{ color: dffColors.white }}>
              {lang === "hi" ? "त्वरित लिंक व नीतियाँ" : "Quick Links & Policies"}
            </strong>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 14px", marginTop: "8px" }}>
              <Link href="/collections/all" style={{ color: dffColors.champagne, textDecoration: "underline" }}>Shop All</Link>
              <Link href="/gifting" style={{ color: dffColors.champagne, textDecoration: "underline" }}>Gifting</Link>
              <Link href="/journal" style={{ color: dffColors.champagne, textDecoration: "underline" }}>Journal</Link>
              <Link href="/track" style={{ color: dffColors.champagne, textDecoration: "underline" }}>Track Order</Link>
              <Link href="/account" style={{ color: dffColors.champagne, textDecoration: "underline" }}>My Account</Link>
              <Link href="/stores" style={{ color: dffColors.champagne, textDecoration: "underline" }}>Shipping &amp; DPDP</Link>
            </div>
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
        <Link href="/collections/all" style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: "0.75rem", minWidth: "56px", padding: "4px" }}>
          <Store size={18} />
          <span>Shop</span>
        </Link>
        <Link href="/gifting" style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: "0.75rem", minWidth: "56px", padding: "4px" }}>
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
        <Link href="/account" style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: "0.75rem", minWidth: "56px", padding: "4px" }}>
          <User size={18} />
          <span>Account</span>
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
                      <div style={{ marginTop: "6px", fontSize: "0.8125rem", color: dffColors.sage, display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                        <span>
                          Applied: <strong>{cart.couponCode}</strong>{" "}
                          {totals.freeShippingCoupon
                            ? "(Free Delivery)"
                            : `(–${formatPaiseToInr(totals.couponDiscountPaise)})`}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            applyCoupon("");
                            setCouponInput("");
                          }}
                          style={{
                            border: "none",
                            background: "transparent",
                            color: "#B91C1C",
                            fontSize: "0.75rem",
                            fontWeight: 600,
                            textDecoration: "underline",
                            cursor: "pointer",
                          }}
                        >
                          Remove
                        </button>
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

            {cart.lines.length > 0 && (() => {
              const freeShip = computeFreeShippingProgress(totals.subtotalPaise);
              return (
                <div
                  style={{
                    padding: "16px 20px",
                    borderTop: `1px solid ${dffColors.border}`,
                    backgroundColor: dffColors.ivory,
                  }}
                >
                  {/* Free-Shipping Progress Bar */}
                  <div style={{ marginBottom: "12px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", fontWeight: 600, marginBottom: "5px", color: freeShip.unlocked ? dffColors.sage : dffColors.brandNavy }}>
                      <span>
                        {freeShip.unlocked || totals.freeShippingCoupon
                          ? "FREE Shipping Unlocked!"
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
                  <p style={{ margin: "0 0 10px", fontSize: "0.75rem", color: dffColors.mutedText }}>
                    Razorpay UPI (GPay / PhonePe / Paytm), Cards &amp; COD • 48-hr freshness replacement promise.
                  </p>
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
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
