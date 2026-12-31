import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { findProductBySlug } from "@/lib/catalogue";
import { fetchStorefrontProductBySlug } from "@/lib/api-client";
import { ProductDetailClient } from "./ProductDetailClient";

async function resolveProduct(slug: string) {
  const staticMatch = findProductBySlug(slug);
  if (staticMatch) return staticMatch;
  try {
    return await fetchStorefrontProductBySlug(slug);
  } catch {
    return undefined;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await resolveProduct(slug);
  if (!product) {
    return {
      title: "Product Not Found — Dry Fruit Farm",
    };
  }
  return {
    title: `${product.name} (${product.disclosure.grade}) — Dry Fruit Farm`,
    description: `${product.shortDescription} Honest net weight, per-100g pricing, and FSSAI verified disclosures from Chirasvi Retail Pvt. Ltd.`,
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = await resolveProduct(slug);
  if (!product) {
    notFound();
  }
  return <ProductDetailClient slug={slug} initialProduct={product} />;
}
