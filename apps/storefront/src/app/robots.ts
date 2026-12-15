import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.STOREFRONT_URL ?? "https://dryfruitfarm.in";
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/cart", "/checkout", "/account", "/track"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
