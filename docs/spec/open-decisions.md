# Phase 0 Open Decisions & Sign-Off Register

Source: Master Specification V1.3 (Sections 01, 22, 23 & Annex 10).  
**Gate Rule:** Owner and engineering close blocking Phase 0 decisions before committing production architecture or live provider cutover.

| ID | Decision / Dependency | Owner | Current Status | Notes / Validation Required |
|---|---|---|---|---|
| OD-01 | Original brand logo, ICC profile & exact navy/gold values | Brand Owner | Open | CMYK 92/85/31/88 (`#020515` approx) and `#D4AF67` gold proposed; validate contrast & fonts (`Manrope`, `Inter`, `Cormorant Garamond`). |
| OD-02 | Razorpay sandbox & approved live account | Business / Eng | Open | Confirm hosted checkout, signature verification, refunds, settlements, and webhook secrets in sandbox first. |
| OD-03 | Shiprocket sandbox & account-visible courier IDs | Business / Eng | Open | Sync live account courier/service IDs; verify explicit `courier_id` AWB assignment & webhook payload schemas. |
| OD-04 | MSG91 DLT templates, AiSensy WhatsApp templates & SES email domain | Business / Eng | Open | Confirm DLT sender ID, approved OTP/order templates, SPF/DKIM/DMARC records. |
| OD-05 | Logic ERP & Invexa stock authority & mapping | Operations / Acct | Open | Proposed: Logic ERP owns physical/accounting stock initially; commerce owns reservations; Invexa supports verification. Define staleness threshold. |
| OD-06 | Commercial rules (shipping fees, free threshold, COD fee/cap, returns, GST/e-invoice) | Owner / Accountant | Open | Confirm HSN/tax classes, GST invoice series, credit notes, COD eligibility rules, and food return quarantine policy. |
| OD-07 | Medusa v2 compatibility & extension PoC (D09) | Engineering | In Progress (Phase 0) | Validate `@medusajs/medusa@2.24.1` custom modules, stock reservation, promotion extensions, and GST snapshot without framework forks. |
| OD-08 | Production India-region hosting, HA/DR sizing & SLO budget | Engineering / Owner | Open | Contabo Cloud PC for dev/staging only; managed private PostgreSQL + dedicated Redis/worker + Cloudflare R2/CDN for production. |
| OD-09 | Data migration, URL redirects & legal compliance (DPDP, FSSAI, CERT-In) | Owner / Legal / Eng | Open | Catalogue/customer consent migration, redirect registry, verified food label disclosures. |
