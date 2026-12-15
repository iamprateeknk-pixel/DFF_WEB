"use client";

import { BookOpen } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { StorefrontShell } from "@/components/StorefrontShell";

const ARTICLES = [
  {
    title: "Mamra vs. California Almonds: Oil Content, Grading & Honest Pricing",
    reviewedAt: "Reviewed 2026-11-15 • DFF Quality Desk",
    summary: "How kernel shape, natural oil content, and per-100g unit pricing help buyers compare almond grades transparently.",
  },
  {
    title: "Why We Recommend Refrigerating Kashmiri Walnut Halves After Opening",
    reviewedAt: "Reviewed 2026-11-15 • DFF Quality Desk",
    summary: "Walnuts contain delicate polyunsaturated Omega-3 oils; airtight cold storage prevents rancidity and preserves light-amber crunch.",
  },
  {
    title: "Reading Dry Fruit Labels: Net Weight vs. Gross Shipping Weight & FSSAI Dates",
    reviewedAt: "Reviewed 2026-11-15 • DFF Compliance Desk",
    summary: "Every Dry Fruit Farm pack separates edible net weight from gross shipping weight so you know exactly what you pay for.",
  },
];

export default function JournalPage() {
  return (
    <StorefrontShell>
      <main style={{ maxWidth: "960px", margin: "0 auto", padding: "24px 20px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
          <BookOpen size={24} color={dffColors.brandNavy} />
          <h1 style={{ margin: 0, fontSize: "1.625rem" }}>Dry Fruit Farm Journal</h1>
        </div>
        <p style={{ margin: "0 0 24px", fontSize: "0.875rem", color: dffColors.mutedText }}>
          Source-reviewed guides on grading, storage, and ingredient transparency (V1.3 Section 05).
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {ARTICLES.map((a) => (
            <article
              key={a.title}
              style={{
                backgroundColor: dffColors.white,
                border: `1px solid ${dffColors.border}`,
                borderRadius: "8px",
                padding: "20px",
              }}
            >
              <div style={{ fontSize: "0.75rem", color: dffColors.sage, fontWeight: 600 }}>
                {a.reviewedAt}
              </div>
              <h2 style={{ margin: "6px 0 8px", fontSize: "1.125rem" }}>{a.title}</h2>
              <p style={{ margin: 0, fontSize: "0.875rem", color: dffColors.mutedText }}>{a.summary}</p>
            </article>
          ))}
        </div>
      </main>
    </StorefrontShell>
  );
}
