"use client";

import { useEffect, useState } from "react";
import { Clock, Search } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { StorefrontShell } from "@/components/StorefrontShell";
import { ProductTile } from "@/components/ProductTile";
import { SYNTHETIC_PRODUCTS, type StorefrontProduct } from "@/lib/catalogue";
import { fetchStorefrontCatalogue } from "@/lib/api-client";

const RECENT_KEY = "dff_recent_searches_v1";
const POPULAR_ALIASES = ["Badam", "Kaju", "Akhrot", "Khajoor", "W180", "DFF-MAMRA-500G"];

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const [results, setResults] = useState<StorefrontProduct[]>(SYNTHETIC_PRODUCTS);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(RECENT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as string[];
        if (Array.isArray(parsed)) setRecent(parsed.slice(0, 6));
      }
      const urlQ = new URLSearchParams(window.location.search).get("q");
      if (urlQ) setQuery(urlQ);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchStorefrontCatalogue(query).then(setResults);
    }, 150);
    return () => clearTimeout(timer);
  }, [query]);

  const recordSearch = (term: string) => {
    const clean = term.trim();
    setQuery(clean);
    if (!clean) return;
    setRecent((prev) => {
      const next = [clean, ...prev.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
      try {
        window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  return (
    <StorefrontShell searchQuery={query} onSearchChange={setQuery}>
      <main style={{ maxWidth: "1440px", margin: "0 auto", padding: "24px 20px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
          <Search size={22} color={dffColors.brandNavy} />
          <h1 style={{ margin: 0, fontSize: "1.625rem" }}>Search Dry Fruit Farm</h1>
        </div>
        <p style={{ margin: "0 0 18px", fontSize: "0.875rem", color: dffColors.mutedText }}>
          Supports English, Hindi, Hinglish aliases (e.g. badam, kaju, akhrot, khajoor), typo
          tolerance, and exact SKUs via <code>/v1/search</code> — with zero PIN code prompt.
        </p>

        {/* Suggestions & Recent Searches */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", marginBottom: "20px" }}>
          <span style={{ fontSize: "0.8125rem", fontWeight: 700, color: dffColors.mutedText }}>
            Popular aliases &amp; SKUs:
          </span>
          {POPULAR_ALIASES.map((alias) => (
            <button
              key={alias}
              type="button"
              onClick={() => recordSearch(alias)}
              style={{
                minHeight: "36px",
                padding: "4px 12px",
                borderRadius: "6px",
                border: `1px solid ${dffColors.border}`,
                backgroundColor: dffColors.white,
                fontSize: "0.8125rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {alias}
            </button>
          ))}
        </div>

        {recent.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", marginBottom: "20px" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "0.8125rem", color: dffColors.mutedText }}>
              <Clock size={14} /> Recent:
            </span>
            {recent.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setQuery(item)}
                style={{
                  minHeight: "34px",
                  padding: "4px 10px",
                  borderRadius: "6px",
                  border: `1px solid ${dffColors.border}`,
                  backgroundColor: dffColors.champagne,
                  fontSize: "0.8125rem",
                  cursor: "pointer",
                }}
              >
                {item}
              </button>
            ))}
          </div>
        )}

        {results.length === 0 ? (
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
              No published products matched &ldquo;{query}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => setQuery("")}
              style={{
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
              Browse All Dry Fruits
            </button>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))", gap: "16px" }}>
            {results.map((p) => (
              <ProductTile key={p.id} product={p} />
            ))}
          </div>
        )}
      </main>
    </StorefrontShell>
  );
}
