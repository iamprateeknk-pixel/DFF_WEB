"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ShieldCheck, Sparkles, Store } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { StorefrontShell } from "@/components/StorefrontShell";
import { ProductTile } from "@/components/ProductTile";
import { OfferBanner } from "@/components/OfferBanner";
import { searchCatalogue } from "@/lib/catalogue";

const CATEGORIES = ["All", "Almonds", "Cashews", "Walnuts", "Dates & Figs"];

export default function StorefrontHomePage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");

  const filteredProducts = useMemo(() => {
    const bySearch = searchCatalogue(searchQuery);
    if (selectedCategory === "All") return bySearch;
    return bySearch.filter((p) => p.category === selectedCategory);
  }, [searchQuery, selectedCategory]);

  return (
    <StorefrontShell searchQuery={searchQuery} onSearchChange={setSearchQuery}>
      <main style={{ maxWidth: "1440px", margin: "0 auto", padding: "20px" }}>
        {/* Compact V3 Editorial Hero */}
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
            Modern Heritage Commerce V3 • Chirasvi Retail Pvt. Ltd.
          </p>
          <h1 style={{ margin: "0 0 10px", fontSize: "clamp(1.5rem, 3vw, 2.25rem)", fontWeight: 700 }}>
            Graded Dry Fruits &amp; Nuts — Honest Pack Weights, Clear Per-100g Pricing
          </h1>
          <p style={{ color: dffColors.champagne, maxWidth: "660px", margin: "0 0 20px", fontSize: "0.9375rem" }}>
            Browse every pack size and nutrition disclosure freely without PIN pop-ups or forced
            login. Delivery serviceability and exact fees verify automatically at checkout.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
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
              Shop Bestsellers
            </a>
            <Link
              href="/checkout"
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
              Test Checkout PIN Auto-Check
            </Link>
          </div>
        </section>

        {/* Public Offer Banners (C01 With-Image & C02 Text-Only) */}
        <section
          aria-label="Current Offers"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            gap: "16px",
            marginBottom: "28px",
          }}
        >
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
              <h2 style={{ margin: 0, fontSize: "1.375rem" }}>Shop Fresh Harvest</h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.875rem", color: dffColors.mutedText }}>
                Switch pack sizes freely — existing cart lines are always preserved (V3-02).
              </p>
            </div>
            <div role="tablist" aria-label="Category filter" style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {CATEGORIES.map((cat) => {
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
              Festive &amp; Corporate Gifting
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
              Verified Ingredient Disclosures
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
              Central Warehouse &amp; 6 Retail Stores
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
