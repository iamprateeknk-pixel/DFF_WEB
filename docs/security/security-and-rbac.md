# Security Baseline & RBAC Matrix

Target Baseline: **OWASP ASVS Level 2** (internal engineering baseline, V1.3 Section 19 & Annex 06).

## Realm Isolation
- **Customer Realm:** Guest checkout + optional Mobile (MSG91) / Email OTP. 3-minute OTP expiry, max 5 attempts, 60-second resend cooldown, single-use challenge, rate-limited per identity/device/IP. HttpOnly Secure SameSite cookies with rotation.
- **Staff Realm:** Completely separate identity store and session cookies. Phishing-resistant MFA/passkeys required for privileged roles (`owner`, `manager`, `accountant`, `technical_maintainer`). Instant session revocation.

## Role & Permission Matrix (Deny by Default)

| Role | Scope | Key Permissions | Explicit Restrictions |
|---|---|---|---|
| `owner` | Global | Policy & commercial approvals, refund approval, role management, publish approval | All sensitive mutations audited |
| `manager` | Global | Operations overview, promotion/CMS approval, exception resolution | Cannot alter secrets without technical workflow |
| `catalogue_staff` | Catalogue | Product/variant/food-profile draft & edit, category management | Cannot approve bulk price overrides or refunds |
| `marketing_staff` | Marketing | Coupon creative & campaign drafts, CMS drafts | Cannot self-publish or modify discount caps |
| `accountant` | Finance | Reconciliation, financial exports, refund requests, credit notes | Maker-checker approval required above refund threshold |
| `warehouse_staff` | Assigned location | Pick, pack, QC tasks assigned to them | Cannot access other branches or customer PII exports |
| `dispatch_staff` | Assigned location | Eligible courier AWB assignment, labels, manifests, handover | Cannot assign disabled couriers |
| `store_manager` | Mapped store only | Store-scoped inventory & fulfillment | Denied cross-branch reads/writes |
| `support_staff` | Support | Masked customer view, order timeline, support tickets | No bulk exports; no unmasked sensitive exports |
| `technical_maintainer` | Technical settings | Provider credentials (masked), health, replay, webhooks | No implicit business/finance/customer data access |

## Non-Negotiable Security Controls
- Server-side object, field, action, and location authorization on every endpoint.
- Signed webhooks verified against raw body before persistence into `inbox_event`.
- Zero card data storage; Razorpay hosted checkout only; public keys only in browser.
- Never log OTPs, credentials, or raw PII; redact sensitive fields in structured logs and audit trails.
- CMS Website Studio uses strict typed block schemas and sanitized Tiptap output — zero arbitrary scripts or untrusted HTML.
