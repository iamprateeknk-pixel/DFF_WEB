import { dffColors, dffLayout, dffMotionMs, dffTypography } from "@dff/design-tokens";

/**
 * Shared UI primitive metadata & class helpers (Phase 0 foundation).
 * Full shadcn/ui + accessible V3 component stories are built in Phase 1.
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
