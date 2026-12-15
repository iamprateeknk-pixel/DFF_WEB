# ADR-0001: Modular Monolith & Medusa v2 Extension Architecture

- **Status:** Proposed (Phase 0 PoC — D09)
- **Date:** 2026-12-15
- **Scope:** DFFCommerce OS (Chirasvi Retail Private Limited / Dry Fruit Farm)

## Context
DFFCommerce OS serves a single legal entity and single brand storefront with one internal admin panel (including warehouse picking/packing and restricted technical settings). It requires robust catalogue, variant, inventory reservation, cart, pricing, promotion, and order capabilities alongside India-specific DFF domains (checkout-only Shiprocket courier policy, Razorpay verification, GST invoicing, Website Studio CMS, gifting, loyalty, and Logic ERP/Invexa sync).

## Decision
1. **Single Modular Monolith Repository:** One private pnpm workspace containing `apps/storefront` (Next.js App Router), `apps/admin` (React + Vite), `apps/commerce-api` (Medusa v2 backend + custom modules + provider adapters), and shared `packages/*`.
2. **Medusa v2 Native Core + Supported Extensions:** Use Medusa v2 (`@medusajs/medusa@2.24.1`) native commerce modules for Product, Pricing, Cart, Inventory, Stock Location, Promotion, and Order. Implement DFF-specific domains strictly as Medusa v2 custom modules (`cms`, `gifting`, `fulfillment`, `taxation`, `crm`, `loyalty`, `omnichannel`) and provider adapters (`razorpay`, `shiprocket`, `aisensy`, `msg91`, `email`, `logic-erp`, `invexa`).
3. **No Framework Forks:** Never modify Medusa framework internals or duplicate native tables. Use module links and versioned REST facade endpoints (`/v1/*`).
4. **No Microservices / Multi-Tenant / Agent Orchestration:** Background workers share the `commerce-api` codebase and recover from a PostgreSQL durable inbox/outbox. Multiple retail stores (4 Jaipur, 2 Jodhpur) are modeled as stock locations, not tenants.

## Consequences
- Faster delivery of core commerce primitives with strong transactional invariants.
- Phase 0 PoC must verify Medusa v2 extension points for stock reservation, promotion cap concurrency, and GST snapshots before Phase 2 core build.
- Clean rollback/exit path: DFF custom domain contracts live in `packages/contracts` and `packages/validation`, decoupled from framework internals.
