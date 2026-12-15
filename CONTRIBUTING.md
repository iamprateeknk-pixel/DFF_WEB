# Contributing to DFFCommerce OS

## Workflow Rules (V1.3 Annex 05 & 09)

1. **Single Coordinated Workflow:** Small, reviewable branches and pull requests. Never push directly to `main` once branch protection is enabled.
2. **No Framework Forks:** Extend Medusa v2 only through supported modules, workflows, links, and provider adapters. Never patch framework internals.
3. **No Secrets in Git:** Use `.env.example` placeholders only. Never commit credentials, OTPs, or production customer data.
4. **Definition of Done:** Every PR must pass:
   - `pnpm typecheck`
   - `pnpm lint`
   - `pnpm test`
   - `pnpm build`
5. **Architectural Changes:** Significant architecture, dependency, or commercial policy changes require an ADR under `docs/adr/` with SPDX licence, bundle impact, and rollback notes.
6. **Money & Time Standards:**
   - Store all currency amounts as **integer paise** (`bigint` in DB, integer in JSON).
   - Store all timestamps in **UTC** (`timestamptz`) and format in **IST (`Asia/Kolkata`)** in UI/documents.
   - Store weights in grams (`numeric(12,3)`), keeping net weight and gross shipping weight distinct.
