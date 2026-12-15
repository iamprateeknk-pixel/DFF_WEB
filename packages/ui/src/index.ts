import { dffColors, dffLayout, dffMotionMs, dffTypography } from "@dff/design-tokens";

/**
 * Shared Modern Heritage Commerce V3 UI Theme, WCAG 2.2 Contrast Guard,
 * IST Timestamp Formatter, and Status Chip Tone Helpers (V1.3 Sections 03, 13, 16, 26).
 */
export const dffTheme = {
  colors: dffColors,
  typography: dffTypography,
  layout: dffLayout,
  motionMs: dffMotionMs,
} as const;

export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error(`Invalid 6-digit hex color: ${hex}`);
  }
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.2 contrast ratio between foreground and background hex colors (1 to 21). */
export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

/** Returns true if colors meet WCAG 2.2 AA (>= 4.5 normal text, >= 3.0 large text). */
export function meetsWcagAA(
  foregroundHex: string,
  backgroundHex: string,
  largeText: boolean = false,
): boolean {
  return contrastRatio(foregroundHex, backgroundHex) >= (largeText ? 3.0 : 4.5);
}

/** Formats a UTC ISO timestamp in Indian Standard Time (Asia/Kolkata) per V1.3 Sec 16. */
export function formatUtcToIst(utcIso: string): string {
  const date = new Date(utcIso);
  if (Number.isNaN(date.getTime())) return utcIso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date) + " IST";
}

export type StatusTone = "success" | "warning" | "danger" | "neutral";

export function getStatusTone(status: string): StatusTone {
  const s = status.toLowerCase();
  if (["confirmed", "captured", "delivered", "qc_passed", "published", "enabled", "healthy"].includes(s)) {
    return "success";
  }
  if (["pending", "unknown", "ndr", "quarantined", "packing", "picking"].includes(s)) {
    return "warning";
  }
  if (["failed", "cancelled", "unserviceable", "rto", "lost", "damaged", "disabled", "dead_letter"].includes(s)) {
    return "danger";
  }
  return "neutral";
}
