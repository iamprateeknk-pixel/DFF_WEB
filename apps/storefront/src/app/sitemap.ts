import type { MetadataRoute } from "next";
import { SYNTHETIC_PRODUCTS } from "@/lib/catalogue";
import { COLLECTION_META } from "@/lib/collections";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = process.env.STOREFRONT_URL ?? "https://dryfruitfarm.in";
  const now = new Date();

  const staticRoutes = ["/", "/search", "/gifting", "/stores", "/journal"].map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: now,
  }));

  const collectionRoutes = Object.keys(COLLECTION_META).map((slug) => ({
    url: `${baseUrl}/collections/${slug}`,
    lastModified: now,
  }));

  const productRoutes = SYNTHETIC_PRODUCTS.map((p) => ({
    url: `${baseUrl}/products/${p.slug}`,
    lastModified: now,
  }));

  return [...staticRoutes, ...collectionRoutes, ...productRoutes];
}
