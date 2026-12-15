# Infrastructure & Deployment Boundaries

Source: V1.3 Section 20 & Annex 05.

- **Local Development:** Root `docker-compose.yml` provisions isolated local PostgreSQL 16 and Redis 7 bound to `127.0.0.1`.
- **Dev / Staging:** Existing Contabo Cloud PC may be used for dev/staging only, with strictly separate sandbox credentials and databases.
- **Production:** Separate India-region infrastructure with managed private PostgreSQL (encrypted daily backups + WAL/PITR), dedicated Redis & background worker, Cloudflare R2 media buckets (public vs. private), and Cloudflare CDN/WAF.
- **Deployment Gate:** Dev → isolated staging → approved production with immutable container images, tested expand/contract migrations, and rehearsed backup restore + rollback drills.
