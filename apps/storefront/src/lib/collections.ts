export const COLLECTION_META: Record<
  string,
  { slug: string; title: string; categoryMatch: string | null; description: string }
> = {
  all: {
    slug: "all",
    title: "All Dry Fruits & Nuts",
    categoryMatch: null,
    description: "Browse every graded pack size with transparent per-100g pricing and zero PIN gate.",
  },
  almonds: {
    slug: "almonds",
    title: "Almonds & Mamra Badam",
    categoryMatch: "Almonds",
    description: "Unbleached Iranian Mamra and California almonds graded by kernel size.",
  },
  cashews: {
    slug: "cashews",
    title: "Whole Cashews (W180 / W240)",
    categoryMatch: "Cashews",
    description: "Creamy Konkan and Goan whole cashews packed fresh in airtight pouches.",
  },
  walnuts: {
    slug: "walnuts",
    title: "Kashmiri Walnuts (Akhrot)",
    categoryMatch: "Walnuts",
    description: "Light-amber, non-bitter Kashmiri walnut halves rich in plant Omega-3.",
  },
  "dates-figs": {
    slug: "dates-figs",
    title: "Dates & Figs (Khajoor / Anjeer)",
    categoryMatch: "Dates & Figs",
    description: "Naturally sweet Jumbo Medjool dates with zero added sugar or glucose glaze.",
  },
};

export function getApiBaseUrl(): string {
  if (process.env.NEXT_PUBLIC_API_URL) return process.env.NEXT_PUBLIC_API_URL;
  if (
    typeof window !== "undefined" &&
    (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost")
  ) {
    return `http://${window.location.hostname}:9000`;
  }
  return "http://localhost:9000";
}
