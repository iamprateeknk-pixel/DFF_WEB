import { dffColors } from "@dff/design-tokens";

export default function StorefrontLoading() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading Dry Fruit Farm"
      style={{
        maxWidth: "1200px",
        margin: "40px auto",
        padding: "24px 20px",
        display: "grid",
        gap: "16px",
      }}
    >
      <div
        style={{
          height: "140px",
          borderRadius: "8px",
          backgroundColor: dffColors.champagne,
          opacity: 0.65,
        }}
      />
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
          gap: "16px",
        }}
      >
        {[1, 2, 3, 4].map((n) => (
          <div
            key={n}
            style={{
              height: "240px",
              borderRadius: "8px",
              backgroundColor: dffColors.white,
              border: `1px solid ${dffColors.border}`,
            }}
          />
        ))}
      </div>
    </main>
  );
}
