"use client";

import { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { StorefrontShell } from "@/components/StorefrontShell";
import { ProductTile } from "@/components/ProductTile";
import { computePer100gPaise, SYNTHETIC_PRODUCTS, type StorefrontProduct } from "@/lib/catalogue";
import { COLLECTION_META } from "@/lib/collections";
import { fetchStorefrontCatalogue } from "@/lib/api-client";

type SortMode = "featured" | "price_asc" | "price_desc" | "per100g_asc";

export default function CollectionPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);
  const meta = COLLECTION_META[slug] ?? {
    slug,
    title: slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    categoryMatch: slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    description: "Graded Dry Fruit Farm collection — browse freely without PIN entry.",
  };

  const [allProducts, setAllProducts] = useState<StorefrontProduct[]>(SYNTHETIC_PRODUCTS);
  const [sortBy, setSortBy] = useState<SortMode>("featured");
  const [inStockOnly, setInStockOnly] = useState(false);

  useEffect(() => {
    void fetchStorefrontCatalogue().then(setAllProducts);
  }, []);

  const products = useMemo(() => {
    let list = allProducts.filter(
      (p) =>
        !meta.categoryMatch ||
        p.category.toLowerCase() === meta.categoryMatch.toLowerCase(),
    );
    if (inStockOnly) {
      list = list.filter((p) => p.variants.some((v) => v.availableQty > 0));
    }

    const sorted = [...list];
    if (sortBy === "price_asc") {
      sorted.sort((a, b) => (a.variants[0]?.pricePaise ?? 0) - (b.variants[0]?.pricePaise ?? 0));
    } else if (sortBy === "price_desc") {
      sorted.sort((a, b) => (b.variants[0]?.pricePaise ?? 0) - (a.variants[0]?.pricePaise ?? 0));
    } else if (sortBy === "per100g_asc") {
      sorted.sort((a, b) => {
        const va = a.variants[0];
        const vb = b.variants[0];
        const pa = va ? computePer100gPaise(va.pricePaise, va.netWeightG) : 0;
        const pb = vb ? computePer100gPaise(vb.pricePaise, vb.netWeightG) : 0;
        return pa - pb;
      });
    }
    return sorted;
  }, [allProducts, meta.categoryMatch, inStockOnly, sortBy]);

  return (
    <StorefrontShell>
      <main style={{ maxWidth: "1440px", margin: "0 auto", padding: "24px 20px" }}>
        <Link
          href="/"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            fontSize: "0.875rem",
            color: dffColors.mutedText,
            marginBottom: "14px",
          }}
        >
          <ArrowLeft size={16} /> Back to Storefront
        </Link>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: "16px",
            marginBottom: "20px",
          }}
        >
          <div>
            <h1 style={{ margin: "0 0 6px", fontSize: "1.625rem" }}>{meta.title}</h1>
            <p style={{ margin: 0, fontSize: "0.875rem", color: dffColors.mutedText }}>
              {meta.description} ({products.length} {products.length === 1 ? "product" : "products"})
            </p>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.875rem", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
              />
              In stock only
            </label>

            <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "0.875rem" }}>
              <span>Sort:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortMode)}
                style={{
                  minHeight: "40px",
                  padding: "6px 10px",
                  borderRadius: "6px",
                  border: `1px solid ${dffColors.border}`,
                  backgroundColor: dffColors.white,
                }}
              >
                <option value="featured">Featured</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="per100g_asc">Best Value (Per 100g)</option>
              </select>
            </label>
          </div>
        </div>

        {/* Collection switcher pills */}
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "20px" }}>
          {Object.values(COLLECTION_META).map((c) => {
            const active = c.slug === meta.slug;
            return (
              <Link
                key={c.slug}
                href={`/collections/${c.slug}`}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  minHeight: "38px",
                  padding: "0 14px",
                  borderRadius: "6px",
                  border: active ? `1.5px solid ${dffColors.brandNavy}` : `1px solid ${dffColors.border}`,
                  backgroundColor: active ? dffColors.brandNavy : dffColors.white,
                  color: active ? dffColors.white : dffColors.brandNavy,
                  fontSize: "0.875rem",
                  fontWeight: 600,
                }}
              >
                {c.title}
              </Link>
            );
          })}
        </div>

        {products.length === 0 ? (
          <div style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "32px", textAlign: "center" }}>
            <p style={{ margin: "0 0 12px" }}>No products match the current filter.</p>
            <Link
              href="/collections/all"
              style={{ display: "inline-flex", alignItems: "center", minHeight: "44px", padding: "0 18px", borderRadius: "6px", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 600 }}
            >
              View All Products
            </Link>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))", gap: "16px" }}>
            {products.map((p) => (
              <ProductTile key={p.id} product={p} />
            ))}
          </div>
        )}
      </main>
    </StorefrontShell>
  );
}
