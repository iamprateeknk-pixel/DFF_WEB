"use client";

import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { dffColors } from "@dff/design-tokens";

export default function StorefrontError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main
      role="alert"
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
      <AlertTriangle size={28} color="#D97706" style={{ marginBottom: "10px" }} />
      <h1 style={{ margin: "0 0 8px", fontSize: "1.375rem", color: dffColors.brandNavy }}>
        Something went wrong while loading this page
      </h1>
      <p style={{ margin: "0 0 20px", fontSize: "0.875rem", color: dffColors.mutedText }}>
        Your shopping cart is safely preserved in your browser. Please retry or return to the
        storefront.
      </p>
      <div style={{ display: "flex", justifyContent: "center", gap: "12px", flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={() => reset()}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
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
          <RefreshCw size={15} /> Try Again
        </button>
        <Link
          href="/"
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
          Back to Home
        </Link>
      </div>
    </main>
  );
}
