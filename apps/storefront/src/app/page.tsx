"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, RotateCcw, ShieldCheck, Sparkles, Store, Truck, XCircle } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { StorefrontShell } from "@/components/StorefrontShell";
import { ProductTile } from "@/components/ProductTile";
import { OfferBanner } from "@/components/OfferBanner";
import { useCart } from "@/components/CartContext";
import { useLanguage } from "@/components/LanguageContext";
import { SYNTHETIC_PRODUCTS, type StorefrontProduct } from "@/lib/catalogue";
import {
  fetchPublicOffers,
  fetchPublishedCmsHome,
  fetchStorefrontCatalogue,
  type PublicPromotionOffer,
} from "@/lib/api-client";

interface RecentOrderLocal {
  orderId: string;
  trackingToken?: string | null;
  items: Array<{
    productSlug: string;
    productName: string;
    packLabel: string;
  }>;
}

const LAST_ORDER_KEY = "dff_last_order_v1";

export default function StorefrontHomePage() {
  const { updateQuantity, openDrawer } = useCart();
  const { lang } = useLanguage();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [products, setProducts] = useState<StorefrontProduct[]>(SYNTHETIC_PRODUCTS);
  const [offers, setOffers] = useState<PublicPromotionOffer[] | null>(null);
  const [cmsHero, setCmsHero] = useState<{
    eyebrow?: string;
    headline?: string;
    subheadline?: string;
  } | null>(null);
  const [recentOrder, setRecentOrder] = useState<RecentOrderLocal | null>(null);

  useEffect(() => {
    void fetchStorefrontCatalogue().then(setProducts);
    void fetchPublicOffers("homepage").then(setOffers);
    void fetchPublishedCmsHome().then(setCmsHero);
    try {
      const raw = window.localStorage.getItem(LAST_ORDER_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as RecentOrderLocal;
        if (parsed && parsed.orderId && Array.isArray(parsed.items)) {
          setRecentOrder(parsed);
        }
      }
    } catch {
      // Ignore client storage errors
    }
  }, []);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.category)));
    return ["All", ...unique];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const bySearch = !q
      ? products
      : products.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q) ||
            p.hindiAliases.some((a) => a.toLowerCase().includes(q)) ||
            p.variants.some((v) => v.sku.toLowerCase().includes(q)),
        );
    if (selectedCategory === "All") return bySearch;
    return bySearch.filter((p) => p.category === selectedCategory);
  }, [products, searchQuery, selectedCategory]);

  const handleBuyAgainItem = (slug: string, packLabel: string) => {
    const prod = products.find((p) => p.slug === slug);
    const variant =
      prod?.variants.find((v) => v.label === packLabel) ?? prod?.variants[0];
    if (!prod || !variant || variant.availableQty <= 0) return;
    updateQuantity(
      {
        productId: prod.id,
        productSlug: prod.slug,
        productName: prod.name,
        variantId: variant.id,
        sku: variant.sku,
        packLabel: variant.label,
        netWeightG: variant.netWeightG,
        grossWeightG: variant.grossWeightG,
        mrpPaise: variant.mrpPaise,
        unitPricePaise: variant.pricePaise,
      },
      1,
    );
    openDrawer();
  };

  return (
    <StorefrontShell searchQuery={searchQuery} onSearchChange={setSearchQuery}>
      <main style={{ maxWidth: "1440px", margin: "0 auto", padding: "20px" }}>
        {/* Compact V3 Editorial Hero (Wired to Website Studio CMS + EN/हिंदी Toggle) */}
        <section
          style={{
            backgroundColor: dffColors.brandNavy,
            color: dffColors.white,
            borderRadius: "8px",
            padding: "32px 28px",
            marginBottom: "24px",
          }}
        >
          <p
            style={{
              color: dffColors.brandGold,
              fontSize: "0.8125rem",
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              fontWeight: 700,
              margin: "0 0 8px",
            }}
          >
            {lang === "hi"
              ? "चिरस्वी रिटेल प्रा. लि. • जयपुर व जोधपुर के 6 सत्यापित स्टोर्स"
              : (cmsHero?.eyebrow ?? "Modern Heritage Commerce V3 • Chirasvi Retail Pvt. Ltd.")}
          </p>
          <h1 style={{ margin: "0 0 10px", fontSize: "clamp(1.5rem, 3vw, 2.25rem)", fontWeight: 700 }}>
            {lang === "hi"
              ? "शुद्ध ग्रेडेड ड्राई फ्रूट्स व नट्स — सही नेट वज़न, स्पष्ट प्रति-100 ग्राम मूल्य"
              : (cmsHero?.headline ??
                "Graded Dry Fruits & Nuts — Honest Pack Weights, Clear Per-100g Pricing")}
          </h1>
          <p style={{ color: dffColors.champagne, maxWidth: "680px", margin: "0 0 20px", fontSize: "0.9375rem" }}>
            {lang === "hi"
              ? "बिना किसी पिन-कोड पॉपअप या अनिवार्य लॉगिन के हर पैक व पोषण जानकारी देखें। चेकआउट पर डिलीवरी और शुल्क स्वतः सत्यापित होते हैं।"
              : (cmsHero?.subheadline ??
                "Browse every pack size and nutrition disclosure freely without PIN pop-ups or forced login. Delivery serviceability and exact fees verify automatically at checkout.")}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center" }}>
            <a
              href="#bestsellers"
              style={{
                display: "inline-flex",
                alignItems: "center",
                minHeight: "44px",
                padding: "0 20px",
                borderRadius: "6px",
                backgroundColor: dffColors.brandGold,
                color: dffColors.brandNavy,
                fontWeight: 700,
              }}
            >
              {lang === "hi" ? "ताज़ा बेस्टसेलर्स देखें" : "Shop Bestsellers"}
            </a>
            <Link
              href="/gifting"
              style={{
                display: "inline-flex",
                alignItems: "center",
                minHeight: "44px",
                padding: "0 20px",
                borderRadius: "6px",
                border: `1px solid ${dffColors.brandGold}`,
                color: dffColors.white,
                fontWeight: 600,
              }}
            >
              {lang === "hi" ? "गिफ्टिंग व कॉर्पोरेट हैंपर्स" : "Build a 4-Jar Gift Hamper"}
            </Link>
            <span style={{ fontSize: "0.78rem", color: dffColors.champagne }}>
              {lang === "hi"
                ? "✓ ₹1,499+ पर मुफ़्त डिलीवरी • ✓ Razorpay UPI व COD • ✓ 48-घंटे रिप्लेसमेंट"
                : "✓ FREE Delivery ₹1,499+ • ✓ Razorpay UPI & COD • ✓ 48-Hr Seal Guarantee"}
            </span>
          </div>
        </section>

        {/* Returning Shopper "Buy Again" Strip — Private Client-Only State (V1.3 Sec 04 & Page 26) */}
        {recentOrder && recentOrder.items.length > 0 && (
          <section
            aria-label="Buy Again"
            style={{
              backgroundColor: dffColors.white,
              border: `1px solid ${dffColors.sage}`,
              borderRadius: "8px",
              padding: "18px 20px",
              marginBottom: "24px",
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <div>
              <div style={{ fontSize: "0.75rem", fontWeight: 700, color: dffColors.sage, textTransform: "uppercase" }}>
                Returning Shopper • Buy Again (Order {recentOrder.orderId})
              </div>
              <div style={{ fontSize: "0.9375rem", fontWeight: 600, marginTop: "2px" }}>
                Replenish your recent Dry Fruit Farm essentials in one tap:
              </div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {recentOrder.items.map((item, idx) => (
                <button
                  key={`${item.productSlug}_${idx}`}
                  type="button"
                  onClick={() => handleBuyAgainItem(item.productSlug, item.packLabel)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    minHeight: "40px",
                    padding: "6px 12px",
                    borderRadius: "6px",
                    border: `1px solid ${dffColors.brandNavy}`,
                    backgroundColor: dffColors.champagne,
                    color: dffColors.brandNavy,
                    fontWeight: 600,
                    fontSize: "0.8125rem",
                    cursor: "pointer",
                  }}
                >
                  <RotateCcw size={14} /> Reorder {item.productName} ({item.packLabel})
                </button>
              ))}
              <Link
                href={
                  recentOrder.trackingToken
                    ? `/track?token=${encodeURIComponent(recentOrder.trackingToken)}`
                    : "/account"
                }
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  minHeight: "40px",
                  padding: "0 12px",
                  borderRadius: "6px",
                  border: `1px solid ${dffColors.border}`,
                  backgroundColor: dffColors.ivory,
                  fontSize: "0.8125rem",
                  fontWeight: 600,
                }}
              >
                Track Order
              </Link>
            </div>
          </section>
        )}

        {/* Public Offer Banners (Live from /v1/promotions/public?placement=homepage or fallback) */}
        <section
          aria-label="Current Offers"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            gap: "16px",
            marginBottom: "28px",
          }}
        >
          {offers && offers.length > 0 ? (
            offers.map((o) => (
              <OfferBanner
                key={o.code}
                mode={o.creative.mode}
                badge={o.creative.mode === "with-image" ? "Campaign Visual (C01)" : "Text-Only Offer (C02)"}
                headline={o.creative.headline}
                terms={o.creative.terms}
                code={o.code}
                imageCaption={o.creative.alt_text}
                focalPointX={o.creative.focal_point_x}
                focalPointY={o.creative.focal_point_y}
                bgHex={o.creative.bg_hex}
                textHex={o.creative.text_hex}
              />
            ))
          ) : (
            <>
              <OfferBanner
                mode="text-only"
                badge="Text-Only Offer (C02)"
                headline="10% off your first order (up to ₹250)"
                terms="Valid on carts ₹500 and above. Server-validated in integer paise at cart & checkout."
                code="WELCOME10"
              />
              <OfferBanner
                mode="with-image"
                badge="Campaign Visual (C01)"
                headline="Flat ₹150 off Festive & Pantry Packs"
                terms="Valid on orders ₹1,200+. Terms remain readable text; never baked solely into images."
                code="FESTIVE150"
                imageCaption="Jaipur & Jodhpur Harvest Gifting Edition"
              />
            </>
          )}
        </section>

        {/* Category Filter Pills & Bestsellers Grid */}
        <section id="bestsellers" style={{ marginBottom: "36px" }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              marginBottom: "16px",
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: "1.375rem" }}>
                {lang === "hi" ? "ताज़ा ग्रेडेड फसल खरीदें" : "Shop Fresh Harvest"}
              </h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.875rem", color: dffColors.mutedText }}>
                {lang === "hi"
                  ? "पैक साइज बदलें और प्रति-100 ग्राम मूल्य की सीधी तुलना करें — आपका कार्ट सुरक्षित रहता है।"
                  : "Switch pack sizes & compare per-100g value freely — existing cart lines are always preserved."}
              </p>
            </div>
            <div role="tablist" aria-label="Category filter" style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {categories.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedCategory(cat)}
                    style={{
                      minHeight: "40px",
                      padding: "6px 14px",
                      borderRadius: "6px",
                      border: active
                        ? `1.5px solid ${dffColors.brandNavy}`
                        : `1px solid ${dffColors.border}`,
                      backgroundColor: active ? dffColors.brandNavy : dffColors.white,
                      color: active ? dffColors.white : dffColors.brandNavy,
                      fontWeight: 600,
                      fontSize: "0.875rem",
                      cursor: "pointer",
                    }}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div
              style={{
                backgroundColor: dffColors.white,
                border: `1px solid ${dffColors.border}`,
                borderRadius: "8px",
                padding: "32px",
                textAlign: "center",
              }}
            >
              <p style={{ margin: "0 0 12px", fontWeight: 600 }}>
                No products matched &ldquo;{searchQuery}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedCategory("All");
                }}
                style={{
                  minHeight: "44px",
                  padding: "0 16px",
                  borderRadius: "6px",
                  border: "none",
                  backgroundColor: dffColors.brandNavy,
                  color: dffColors.white,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Reset Search &amp; Filters
              </button>
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))",
                gap: "16px",
              }}
            >
              {filteredProducts.map((product) => (
                <ProductTile key={product.id} product={product} />
              ))}
            </div>
          )}
        </section>

        {/* Radical Transparency Comparison: Dry Fruit Farm vs. Loose / Unverified Market */}
        <section
          aria-label="Why Dry Fruit Farm Comparison"
          style={{
            backgroundColor: dffColors.white,
            border: `1px solid ${dffColors.border}`,
            borderRadius: "8px",
            padding: "24px",
            marginBottom: "28px",
          }}
        >
          <div style={{ marginBottom: "16px" }}>
            <div style={{ fontSize: "0.75rem", fontWeight: 700, color: dffColors.sage, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              {lang === "hi" ? "पूर्ण पारदर्शिता • कोई छिपा हुआ तत्व नहीं" : "Radical Transparency • Zero Guesswork"}
            </div>
            <h2 style={{ margin: "4px 0 6px", fontSize: "1.375rem" }}>
              {lang === "hi"
                ? "ड्राई फ्रूट फार्म बनाम खुले बाज़ार के पैक: साफ़ अंतर देखें"
                : "Why Dry Fruit Farm? Graded DFF Packs vs. Loose Market"}
            </h2>
            <p style={{ margin: 0, fontSize: "0.875rem", color: dffColors.mutedText }}>
              {lang === "hi"
                ? "हर पैक जयपुर सेंट्रल वेयरहाउस से सीधे सील, वज़न-सत्यापित और FEFO बैच-ट्रैक्ड होकर निकलता है।"
                : "Built on verifiable proof — honest weights, clean-label purity, batch traceability, and 6 real Rajasthan stores."}
            </p>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
              <thead>
                <tr style={{ borderBottom: `2px solid ${dffColors.brandNavy}`, textAlign: "left" }}>
                  <th style={{ padding: "10px 8px" }}>{lang === "hi" ? "गुणवत्ता मानक" : "Quality Check"}</th>
                  <th style={{ padding: "10px 8px", color: dffColors.sage }}>
                    Dry Fruit Farm (Chirasvi Retail)
                  </th>
                  <th style={{ padding: "10px 8px", color: dffColors.mutedText }}>
                    {lang === "hi" ? "खुला / असत्यापित बाज़ार" : "Loose / Unverified Market"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {[
                  [
                    lang === "hi" ? "खाद्य नेट वज़न व मूल्य" : "Edible Net Weight & Pricing",
                    "Separate Net vs. Gross Weight + exact ₹/100g shown upfront",
                    "Often includes pouch/jar weight; unclear per-100g rate",
                  ],
                  [
                    lang === "hi" ? "शुद्धता व कोटिंग" : "Purity & Zero Adulteration",
                    "100% Unbleached, zero mineral oil polish, zero sugar glaze",
                    "Frequently bleached or oil-polished to mask older stock",
                  ],
                  [
                    lang === "hi" ? "ग्रेड व उत्पत्ति" : "Single-Grade & Origin Clarity",
                    "Published grade (Mamra, W180, Snow-White) + exact origin",
                    "Mixed sizes and undocumented crop sources",
                  ],
                  [
                    lang === "hi" ? "बैच व ताज़गी (FEFO)" : "Batch Traceability & Freshness",
                    "Small-batch N2-flushed pouches, FEFO expiry scan at packing",
                    "Open bins exposed to humidity; no batch recall traceability",
                  ],
                  [
                    lang === "hi" ? "विश्वास व रिप्लेसमेंट" : "Accountability & Replacement",
                    "6 physical Jaipur & Jodhpur stores + 48-hr seal replacement",
                    "Anonymous marketplace seller; difficult quality claims",
                  ],
                ].map(([check, dffVal, looseVal]) => (
                  <tr key={check} style={{ borderBottom: `1px solid ${dffColors.border}` }}>
                    <td style={{ padding: "10px 8px", fontWeight: 700 }}>{check}</td>
                    <td style={{ padding: "10px 8px", color: dffColors.deepNavy }}>
                      <span style={{ display: "inline-flex", alignItems: "flex-start", gap: "6px" }}>
                        <CheckCircle2 size={16} color={dffColors.sage} style={{ flexShrink: 0, marginTop: "2px" }} />
                        {dffVal}
                      </span>
                    </td>
                    <td style={{ padding: "10px 8px", color: dffColors.mutedText }}>
                      <span style={{ display: "inline-flex", alignItems: "flex-start", gap: "6px" }}>
                        <XCircle size={16} color="#B91C1C" style={{ flexShrink: 0, marginTop: "2px" }} />
                        {looseVal}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 4-Stage Farm-to-Doorstep Quality Journey (Jaipur HQ to Pan-India) */}
        <section
          aria-label="4-Stage Quality Journey"
          style={{
            backgroundColor: dffColors.ivory,
            border: `1px solid ${dffColors.border}`,
            borderRadius: "8px",
            padding: "22px",
            marginBottom: "28px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "14px" }}>
            <Truck size={18} color={dffColors.brandNavy} />
            <h2 style={{ margin: 0, fontSize: "1.1875rem" }}>
              {lang === "hi"
                ? "हर पैक आप तक ताज़ा कैसे पहुँचता है (4-चरणीय गुणवत्ता प्रक्रिया)"
                : "How Every Pack Reaches You Fresh — 4-Stage Quality Journey"}
            </h2>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
            {[
              {
                step: "01",
                title: "Direct Origin Sourcing",
                desc: "Hand-selected harvests from Iran (Mamra), Kashmir (Walnuts), Goa (W180), and Jordan (Medjool).",
              },
              {
                step: "02",
                title: "Calibrated Grading & QC",
                desc: "Checked at Jaipur Central Warehouse (302001) for uniform size, crunch, and zero moisture damage.",
              },
              {
                step: "03",
                title: "N2-Flushed Small-Batch Seal",
                desc: "Airtight zip-lock pouches stamped with FEFO lot expiry, net/gross weight, and FSSAI verification.",
              },
              {
                step: "04",
                title: "4-Courier Live Tracked Delivery",
                desc: "Dispatched via Blue Dart, Delhivery, Shiprocket, or Shipmozo with real-time IST parcel tracking.",
              },
            ].map((s) => (
              <div
                key={s.step}
                style={{
                  backgroundColor: dffColors.white,
                  border: `1px solid ${dffColors.border}`,
                  borderRadius: "6px",
                  padding: "14px",
                }}
              >
                <div style={{ fontSize: "0.75rem", fontWeight: 800, color: dffColors.brandGold }}>
                  STEP {s.step}
                </div>
                <div style={{ fontWeight: 700, fontSize: "0.9375rem", margin: "4px 0" }}>
                  {s.title}
                </div>
                <div style={{ fontSize: "0.8125rem", color: dffColors.mutedText }}>{s.desc}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Gifting & Verified Trust Strip */}
        <section
          id="gifting"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: "16px",
          }}
        >
          <Link
            href="/gifting"
            style={{
              backgroundColor: dffColors.white,
              border: `1px solid ${dffColors.border}`,
              borderRadius: "8px",
              padding: "20px",
              display: "block",
            }}
          >
            <Sparkles size={20} color={dffColors.brandNavy} />
            <h3 style={{ margin: "10px 0 6px", fontSize: "1.0625rem" }}>
              {lang === "hi" ? "त्योहार व कॉर्पोरेट गिफ्टिंग" : "Festive & Corporate Gifting"}
            </h3>
            <p style={{ margin: 0, fontSize: "0.875rem", color: dffColors.mutedText }}>
              Curated 4-jar hampers with transparent pricing, GST invoicing, and multi-address
              corporate dispatch across India.
            </p>
          </Link>
          <Link
            href="/collections/all"
            style={{
              backgroundColor: dffColors.white,
              border: `1px solid ${dffColors.border}`,
              borderRadius: "8px",
              padding: "20px",
              display: "block",
            }}
          >
            <ShieldCheck size={20} color={dffColors.sage} />
            <h3 style={{ margin: "10px 0 6px", fontSize: "1.0625rem" }}>
              {lang === "hi" ? "सत्यापित पोषण व सामग्री विवरण" : "Verified Ingredient Disclosures"}
            </h3>
            <p style={{ margin: 0, fontSize: "0.875rem", color: dffColors.mutedText }}>
              Every product page publishes grade, origin, allergens, storage guidance, and FSSAI
              verification date — zero fabricated claims.
            </p>
          </Link>
          <Link
            href="/stores"
            style={{
              backgroundColor: dffColors.white,
              border: `1px solid ${dffColors.border}`,
              borderRadius: "8px",
              padding: "20px",
              display: "block",
            }}
          >
            <Store size={20} color={dffColors.brandNavy} />
            <h3 style={{ margin: "10px 0 6px", fontSize: "1.0625rem" }}>
              {lang === "hi" ? "जयपुर सेंट्रल वेयरहाउस व 6 स्टोर्स" : "Central Warehouse & 6 Retail Stores"}
            </h3>
            <p style={{ margin: 0, fontSize: "0.875rem", color: dffColors.mutedText }}>
              Dispatched from our central Jaipur warehouse; backed by 4 Jaipur and 2 Jodhpur Dry
              Fruit Farm retail locations.
            </p>
          </Link>
        </section>
      </main>
    </StorefrontShell>
  );
}
