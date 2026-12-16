import Link from "next/link";
import { dffColors } from "@dff/design-tokens";

export default function StorefrontNotFound() {
  return (
    <main
      style={{
        maxWidth: "640px",
        margin: "64px auto",
        padding: "28px",
        backgroundColor: dffColors.white,
        border: `1px solid ${dffColors.border}`,
        borderRadius: "8px",
        textAlign: "center",
      }}
    >
      <p style={{ margin: "0 0 6px", fontSize: "0.8125rem", fontWeight: 700, color: dffColors.brandGold }}>
        404 • DRY FRUIT FARM
      </p>
      <h1 style={{ margin: "0 0 8px", fontSize: "1.5rem", color: dffColors.brandNavy }}>
        Page Not Found
      </h1>
      <p style={{ margin: "0 0 20px", fontSize: "0.875rem", color: dffColors.mutedText }}>
        The product pack or page you requested could not be found. Browse our fresh harvest or
        search by English, Hindi, or Hinglish name.
      </p>
      <div style={{ display: "flex", justifyContent: "center", gap: "12px", flexWrap: "wrap" }}>
        <Link
          href="/"
          style={{
            display: "inline-flex",
            alignItems: "center",
            minHeight: "44px",
            padding: "0 18px",
            borderRadius: "6px",
            backgroundColor: dffColors.brandNavy,
            color: dffColors.white,
            fontWeight: 600,
          }}
        >
          Shop Dry Fruits
        </Link>
        <Link
          href="/search"
          style={{
            display: "inline-flex",
            alignItems: "center",
            minHeight: "44px",
            padding: "0 18px",
            borderRadius: "6px",
            border: `1px solid ${dffColors.border}`,
            backgroundColor: dffColors.ivory,
            fontWeight: 600,
          }}
        >
          Search Catalogue
        </Link>
      </div>
    </main>
  );
}
