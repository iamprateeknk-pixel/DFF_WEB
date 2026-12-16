# DFFCommerce OS

Dedicated single-company D2C e-commerce platform for **Chirasvi Retail Private Limited / Dry Fruit Farm**.

- **Master Specification:** [DFF_Dedicated_Ecommerce_Development_V1_3.pdf](docs/spec/DFF_Dedicated_Ecommerce_Development_V1_3.pdf) | [DOCX](docs/spec/DFF_Dedicated_Ecommerce_Development_V1_3.docx)
- **Architecture:** Single-company modular monolith — Next.js App Router Storefront, React/Vite Internal Admin, and Medusa v2 Commerce API + custom extension modules.
- **Design System:** Modern Heritage Commerce V3 (Navy `#020515`, Gold `#D4AF67`, Ivory `#FAF8F2`, White `#FFFFFF`, Champagne `#EFE3CB`, Sage `#60765C`).

## Non-Negotiable Principles (V1.3)

1. **Trust First:** Honest product metadata, transparent pricing in integer paise, verified payments, and DFF-branded tracking with real events only.
2. **Checkout-Only PIN Verification (D04):** Zero PIN code gates on browsing, search, product pages, or cart. Serviceability is checked automatically on checkout address entry.
3. **Local Courier Policy Authority (D05):** Disabled couriers in DFF admin are strictly excluded from quotes, fallback, manual assignment, and AWB dispatch.
4. **Reliable Commerce:** Server-authoritative cart/promotion/payment verification, atomic stock reservations, and durable inbox/outbox reconciliation.
5. **Single-Company Ownership:** Own products only. No multi-tenant SaaS, software resale, or multi-agent runtime.

## Repository Layout

```text
├── apps/
│   ├── storefront/          # Next.js App Router storefront / BFF (port 3000)
│   ├── admin/               # React + Vite internal admin panel (port 5173)
│   └── commerce-api/        # Medusa v2 backend, custom modules & provider adapters (port 9000)
├── packages/
│   ├── design-tokens/       # V3 brand tokens & CSS variables
│   ├── ui/                  # Shared accessible UI primitives
│   ├── contracts/           # OpenAPI 3.1 contract, error envelope & API DTOs
│   ├── auth/                # Customer/staff realm types & RBAC permission matrix
│   └── validation/          # Zod schemas (PIN, paise money, checkout quote, courier policy)
├── infrastructure/          # Local Docker Compose & deployment configs
├── tests/                   # E2E, contract & P0/V3/C acceptance test matrix
└── docs/
    ├── spec/                # Master V1.3 specification & open decisions register
    ├── adr/                 # Architecture Decision Records
    ├── architecture/        # System boundaries & Medusa native vs. custom ownership
    ├── database/            # Logical ERD & physical schema invariants
    ├── api/                 # OpenAPI 3.1 starter specification
    ├── security/            # OWASP ASVS L2 baseline & RBAC matrix
    └── runbooks/            # Local setup & operational recovery runbooks
```

## Quick Start (Local Development)

### Prerequisites
- Node.js `>=22.22.0 <23`
- pnpm `>=10` (`corepack enable`)
- Docker & Docker Compose (for local PostgreSQL 16 and Redis 7)

### Setup
```bash
cp .env.example .env
pnpm install
pnpm db:up
pnpm db:migrate
pnpm db:seed
pnpm verify
```

### Run Apps
```bash
pnpm dev:api         # Commerce API on http://localhost:9000
pnpm dev:storefront  # Storefront on http://localhost:3000
pnpm dev:admin       # Internal Admin on http://localhost:5173
```

## Engineering Documentation

- [Open Decisions Register (Phase 0)](docs/spec/open-decisions.md)
- [ADR-0001: Modular Monolith & Medusa v2 Extension Architecture](docs/adr/0001-modular-monolith-medusa-v2.md)
- [ADR-0002: Checkout-Only PIN & Local Courier Policy Enforcement](docs/adr/0002-checkout-only-pin-and-courier-policy.md)
- [ADR-0003: Payment Safety, Integer Paise & Immutable Financial Snapshots](docs/adr/0003-payment-safety-paise-and-financial-snapshots.md)
- [ADR-0004: Approved UI Tooling & V3 Design System](docs/adr/0004-approved-ui-tooling-and-v3-design-system.md)
- [Native vs. Custom Ownership Matrix](docs/architecture/native-vs-custom-ownership.md)
- [Logical ERD & Data Invariants](docs/database/erd-and-invariants.md)
- [OpenAPI 3.1 Starter Contract](docs/api/openapi.yaml)
- [Security Baseline & RBAC Matrix](docs/security/security-and-rbac.md)
- [Debugging & Operational Recovery Runbook](docs/runbooks/debugging-and-recovery.md)
- [P0 / V3 / C Acceptance Test Matrix](tests/acceptance-matrix.md)
