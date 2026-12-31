import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CartProvider } from "@/components/CartContext";
import { LanguageProvider } from "@/components/LanguageContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dry Fruit Farm — Modern Heritage Dry Fruits, Nuts & Gifting",
  description:
    "Direct-to-consumer store for Chirasvi Retail Private Limited / Dry Fruit Farm. Transparent pricing, honest ingredients, and nationwide delivery verified at checkout.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <LanguageProvider>
          <CartProvider>{children}</CartProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
