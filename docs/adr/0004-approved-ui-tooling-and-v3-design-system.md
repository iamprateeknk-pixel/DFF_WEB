# ADR-0004: Approved UI Tooling & Modern Heritage Commerce V3 Design System

- **Status:** Accepted (Phase 0/1 Baseline — D07, Annex 01 & 02)
- **Date:** 2026-12-15

## Context
DFFCommerce OS requires a distinct, trustworthy D2C identity ("Modern Heritage Commerce V3") that avoids generic SaaS templates, heavy multi-engine animations, and inaccessible UI widgets.

## Decision
1. **Color & Typography Tokens (`packages/design-tokens`):**
   - Primary Navy: `#020515` (CMYK 92/85/31/88 approx — pending ICC profile sign-off)
   - Brand Gold: `#D4AF67` (accents & dark-background CTA; never tiny text on ivory)
   - Shopping Surfaces: Ivory `#FAF8F2` and White `#FFFFFF`
   - Supporting: Deep Navy `#141A30`, Champagne `#EFE3CB`, Sage `#60765C`, Border `#E5E2DA`, Muted Text `#646B79`
   - Fonts: `Manrope` (shopping), `Inter` (admin), `Cormorant Garamond` (restrained editorial)
2. **Approved UI Stack (Pinned & Audited):**
   - Storefront: Next.js App Router, Tailwind CSS, shadcn/ui primitives, Lucide icons, Motion (single animation engine), Embla Carousel (no autoplay by default).
   - Admin: React + Vite, Tailwind CSS, shadcn/ui (Medusa UI reused only where it avoids rebuilding equivalents), TanStack Table & Query, React Hook Form + Zod, Recharts, Tiptap (sanitized Website Studio), dnd-kit (with keyboard reorder).
3. **Excluded by Default:** No second animation engine, no 3D/WebGL gimmicks, no generic gradients or glassmorphism, no unreviewed component dump.
4. **Performance & Accessibility Budget:** WCAG 2.2 AA contrast, 44px preferred touch targets, `prefers-reduced-motion` honored, real-user p75 LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1.

## Consequences
- Consistent visual language shared across storefront and admin via `packages/design-tokens` and `packages/ui`.
- Every new UI dependency must record version, SPDX licence, bundle impact, and keyboard/reduced-motion behavior before admission.
