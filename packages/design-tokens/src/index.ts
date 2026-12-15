/**
 * Modern Heritage Commerce V3 Design Tokens
 * Source: DFFCommerce OS Master Specification V1.3 (Sections 03, 24 & Annex 02)
 */
export const dffColors = {
  brandNavy: "#020515", // Approximate CMYK 92/85/31/88 — confirm with ICC profile in Phase 0
  brandGold: "#D4AF67", // Proposed accent & dark-background CTA; never tiny text on ivory
  ivory: "#FAF8F2",
  white: "#FFFFFF",
  deepNavy: "#141A30",
  champagne: "#EFE3CB",
  sage: "#60765C",
  border: "#E5E2DA",
  mutedText: "#646B79",
} as const;

export const dffTypography = {
  shopping: "'Manrope', system-ui, -apple-system, sans-serif",
  admin: "'Inter', system-ui, -apple-system, sans-serif",
  editorial: "'Cormorant Garamond', Georgia, serif",
} as const;

export const dffLayout = {
  spacingUnitPx: 4,
  maxContentWidthPx: 1440,
  desktopColumns: 12,
  mobileColumns: 4,
  radiusSmPx: 4,
  radiusMdPx: 8,
  minTouchTargetPx: 44,
} as const;

export const dffMotionMs = {
  hoverStepper: 150,
  feedback: 200,
  drawer: 260,
  confirmation: 400,
} as const;
