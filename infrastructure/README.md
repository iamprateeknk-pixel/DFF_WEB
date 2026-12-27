# Infrastructure & Deployment Boundaries

Source: V1.3 Section 20 & Annex 05.

- **Local Development:** Root `docker-compose.yml` provisions isolated local PostgreSQL 16 and Redis 7 bound to `127.0.0.1`.
- **Dev / Staging:** Existing Contabo Cloud PC may be used for dev/staging only, with strictly separate sandbox credentials and databases.
- **Production:** Separate India-region infrastructure with managed private PostgreSQL (encrypted daily backups + WAL/PITR), dedicated Redis & background worker, Cloudflare R2 media buckets (public vs. private), and Cloudflare CDN/WAF.
- **Deployment Gate:** Dev → isolated staging → approved production with immutable container images, tested expand/contract migrations, and rehearsed backup restore + rollback drills.

## Container & Staging Stack Files
- `docker/Dockerfile.api`, `docker/Dockerfile.storefront`, `docker/Dockerfile.admin` — non-root multi-stage production builds with container `HEALTHCHECK` probes.
- `docker/nginx.admin.conf` — SPA fallback (`try_files`) and security headers for the Admin Portal container.
- `docker/docker-compose.staging.yml` + `docker/Caddyfile` — hardened full-stack staging deployment wiring PostgreSQL 16, Redis 7, Commerce API, Storefront, Admin SPA, and automatic-HTTPS Caddy reverse proxy (enforcing `Cache-Control: private, no-store` on `/checkout*`, `/account*`, `/track*`, `/cart*`, and Admin).

```bash
# Validate staging compose manifest
POSTGRES_PASSWORD=staging_pass docker compose -f infrastructure/docker/docker-compose.staging.yml --env-file .env.example config
```
