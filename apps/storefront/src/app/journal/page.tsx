"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { StorefrontShell } from "@/components/StorefrontShell";
import { fetchJournalArticles, type JournalArticleDto } from "@/lib/api-client";

const FALLBACK_ARTICLES: JournalArticleDto[] = [
  {
    id: "jrn_1",
    slug: "mamra-vs-california-almonds",
    title: "Mamra vs. California Almonds: Oil Content, Grading & Honest Pricing",
    author: "DFF Quality & Grading Desk",
    reviewed_at: "2026-11-15",
    summary:
      "How kernel shape, natural oil content, and per-100g unit pricing help buyers compare almond grades transparently.",
    body_markdown:
      "Iranian Mamra almonds are cultivated along mountain valleys and retain higher natural monounsaturated oils than irrigated sweet almonds. Always compare per-100g pricing and unbleached skin texture.",
    related_product_slugs: ["iranian-mamra-almonds"],
    faqs: [
      {
        question: "Should Mamra almonds be soaked overnight?",
        answer: "Soaking 5–6 Mamra kernels overnight softens the skin and aids digestion.",
      },
    ],
  },
  {
    id: "jrn_2",
    slug: "refrigerating-kashmiri-walnuts",
    title: "Why We Recommend Refrigerating Kashmiri Walnut Halves After Opening",
    author: "DFF Quality & Grading Desk",
    reviewed_at: "2026-11-15",
    summary:
      "Walnuts contain delicate polyunsaturated Omega-3 oils; airtight cold storage prevents rancidity and preserves light-amber crunch.",
    body_markdown:
      "Raw snow-white Kashmiri walnut halves are rich in plant ALA Omega-3 fatty acids that oxidize in warm kitchens. Store opened packs in an airtight container in the refrigerator.",
    related_product_slugs: ["kashmiri-snow-white-walnut-kernels"],
    faqs: [
      {
        question: "How long do walnut kernels stay fresh when refrigerated?",
        answer: "Up to 5 months from packaging when sealed airtight away from moisture.",
      },
    ],
  },
  {
    id: "jrn_3",
    slug: "net-weight-vs-gross-shipping-weight",
    title: "Reading Dry Fruit Labels: Net Weight vs. Gross Shipping Weight & FSSAI Dates",
    author: "DFF Food Safety & Compliance Desk",
    reviewed_at: "2026-11-15",
    summary:
      "Every Dry Fruit Farm pack separates edible net weight from gross shipping weight so you know exactly what you pay for.",
    body_markdown:
      "Per-100g pricing on Dry Fruit Farm is computed strictly against edible net weight—never including pouch or carton weight.",
    related_product_slugs: ["goan-jumbo-cashews-w180", "jumbo-medjool-dates"],
    faqs: [
      {
        question: "Why is gross weight shown at checkout?",
        answer: "Carriers calculate freight slabs using packed gross weight, whereas unit food price uses edible net weight.",
      },
    ],
  },
];

export default function JournalPage() {
  const [articles, setArticles] = useState<JournalArticleDto[]>(FALLBACK_ARTICLES);

  useEffect(() => {
    void fetchJournalArticles().then((live) => {
      if (live && live.length > 0) setArticles(live);
    });
  }, []);

  return (
    <StorefrontShell>
      <main style={{ maxWidth: "960px", margin: "0 auto", padding: "24px 20px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
          <BookOpen size={24} color={dffColors.brandNavy} />
          <h1 style={{ margin: 0, fontSize: "1.625rem" }}>Dry Fruit Farm Journal</h1>
        </div>
        <p style={{ margin: "0 0 24px", fontSize: "0.875rem", color: dffColors.mutedText }}>
          Source-reviewed guides on grading, storage, and ingredient transparency with FAQs &amp;
          related packs (V1.3 Section 05).
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {articles.map((a) => (
            <article
              key={a.slug}
              style={{
                backgroundColor: dffColors.white,
                border: `1px solid ${dffColors.border}`,
                borderRadius: "8px",
                padding: "22px",
              }}
            >
              <div style={{ fontSize: "0.75rem", color: dffColors.sage, fontWeight: 600 }}>
                Reviewed {a.reviewed_at} • {a.author}
              </div>
              <h2 style={{ margin: "6px 0 8px", fontSize: "1.125rem" }}>{a.title}</h2>
              <p style={{ margin: "0 0 10px", fontSize: "0.875rem", color: dffColors.deepNavy }}>
                {a.body_markdown || a.summary}
              </p>

              {a.faqs.length > 0 && (
                <div style={{ marginTop: "12px", padding: "12px", borderRadius: "6px", backgroundColor: dffColors.ivory, fontSize: "0.8125rem" }}>
                  {a.faqs.map((faq, idx) => (
                    <div key={idx}>
                      <strong>FAQ: {faq.question}</strong>
                      <div style={{ color: dffColors.mutedText, marginTop: "2px" }}>{faq.answer}</div>
                    </div>
                  ))}
                </div>
              )}

              {a.related_product_slugs.length > 0 && (
                <div style={{ marginTop: "12px", display: "flex", gap: "8px", flexWrap: "wrap", fontSize: "0.8125rem", alignItems: "center" }}>
                  <span style={{ color: dffColors.mutedText }}>Related Packs:</span>
                  {a.related_product_slugs.map((slug) => {
                    const label = slug
                      .split("-")
                      .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : ""))
                      .join(" ");
                    return (
                      <Link
                        key={slug}
                        href={`/products/${slug}`}
                        style={{
                          color: dffColors.brandNavy,
                          fontWeight: 600,
                          textDecoration: "underline",
                          padding: "2px 8px",
                          borderRadius: "999px",
                          backgroundColor: dffColors.ivory,
                          border: `1px solid ${dffColors.border}`,
                        }}
                      >
                        {label}
                      </Link>
                    );
                  })}
                </div>
              )}
            </article>
          ))}
        </div>
      </main>
    </StorefrontShell>
  );
}
