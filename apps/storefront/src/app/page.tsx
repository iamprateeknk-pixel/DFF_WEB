import { dffColors } from "@dff/design-tokens";

const CATEGORIES = [
  "Almonds & California Badam",
  "Kashmiri Walnuts",
  "Cashews & W180/W240",
  "Pistachios & Roasted Nuts",
  "Dates, Figs & Raisins",
  "Festive & Corporate Gifting",
];

export default function StorefrontHomePage() {
  return (
    <main>
      {/* Top Announcement Bar */}
      <div
        style={{
          backgroundColor: dffColors.brandNavy,
          color: dffColors.ivory,
          textAlign: "center",
          padding: "8px 16px",
          fontSize: "0.875rem",
        }}
      >
        Chirasvi Retail Pvt. Ltd. • Dry Fruit Farm — Transparent pricing, no PIN gate while browsing
      </div>

      {/* Compact Brand Header & Visible Search */}
      <header
        style={{
          backgroundColor: dffColors.white,
          borderBottom: `1px solid ${dffColors.border}`,
        }}
      >
        <div
          style={{
            maxWidth: "1440px",
            margin: "0 auto",
            padding: "16px 24px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "16px",
          }}
        >
          <strong style={{ fontSize: "1.25rem", letterSpacing: "0.02em" }}>
            DRY FRUIT FARM
          </strong>
          <form role="search" style={{ flex: "1 1 320px", maxWidth: "520px" }}>
            <label htmlFor="dff-search" style={{ position: "absolute", left: "-9999px" }}>
              Search dry fruits, nuts, and gifts
            </label>
            <input
              id="dff-search"
              type="search"
              placeholder="Search almonds, kaju, akhrot, gifting hampers..."
              style={{
                width: "100%",
                minHeight: "44px",
                padding: "8px 14px",
                borderRadius: "6px",
                border: `1px solid ${dffColors.border}`,
                backgroundColor: dffColors.ivory,
              }}
            />
          </form>
          <nav aria-label="Primary actions" style={{ display: "flex", gap: "16px" }}>
            <span>Account</span>
            <span>Cart (0)</span>
          </nav>
        </div>
      </header>

      {/* Compact V3 Hero (No Full-Screen Gate) */}
      <section
        style={{
          maxWidth: "1440px",
          margin: "24px auto",
          padding: "0 24px",
        }}
      >
        <div
          style={{
            backgroundColor: dffColors.brandNavy,
            color: dffColors.white,
            borderRadius: "8px",
            padding: "40px 32px",
          }}
        >
          <p
            style={{
              color: dffColors.brandGold,
              fontSize: "0.875rem",
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              marginTop: 0,
            }}
          >
            Phase 0 Foundation — Modern Heritage Commerce V3
          </p>
          <h1 style={{ margin: "8px 0 12px", fontSize: "2rem", fontWeight: 600 }}>
            Honest Dry Fruits, Graded &amp; Packed Fresh
          </h1>
          <p style={{ color: dffColors.champagne, maxWidth: "640px", margin: "0 0 24px" }}>
            Browse every pack size and per-100g price freely. Delivery serviceability and exact
            shipping fees verify automatically when you enter your address at checkout.
          </p>
          <a
            href="#categories"
            style={{
              display: "inline-block",
              backgroundColor: dffColors.brandGold,
              color: dffColors.brandNavy,
              padding: "12px 20px",
              borderRadius: "6px",
              fontWeight: 600,
              minHeight: "44px",
            }}
          >
            Explore Categories
          </a>
        </div>
      </section>

      {/* Category Shortcuts */}
      <section
        id="categories"
        style={{
          maxWidth: "1440px",
          margin: "32px auto",
          padding: "0 24px 48px",
        }}
      >
        <h2 style={{ fontSize: "1.25rem", marginBottom: "16px" }}>Shop by Category</h2>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
            gap: "16px",
          }}
        >
          {CATEGORIES.map((category) => (
            <div
              key={category}
              style={{
                backgroundColor: dffColors.white,
                border: `1px solid ${dffColors.border}`,
                borderRadius: "8px",
                padding: "20px 16px",
                fontWeight: 500,
              }}
            >
              {category}
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
