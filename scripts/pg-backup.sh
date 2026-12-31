#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# DFFCommerce OS — Automated PostgreSQL 16 Backup Script (14-Day Rolling Retention)
# Recommended Cron (Daily 2:00 AM IST = 20:30 UTC):
#   30 20 * * * /opt/dff-web/scripts/pg-backup.sh >> /var/log/dff-pg-backup.log 2>&1
# =============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${1:-$ROOT_DIR/.env.prod}"
COMPOSE_FILE="$ROOT_DIR/infrastructure/docker/docker-compose.prod.yml"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/dff-postgres}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERROR: $ENV_FILE not found."
  exit 1
fi

# shellcheck disable=SC1090
source "$ENV_FILE"

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="$BACKUP_DIR/dff_pg_${STAMP}.sql.gz"

echo "[$(date -u +%FT%TZ)] Starting PostgreSQL backup -> $OUT_FILE"
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" exec -T postgres \
  pg_dump -U "${POSTGRES_USER:-dff_prod}" -d "${POSTGRES_DB:-dff_commerce}" --no-owner --no-acl \
  | gzip -9 > "$OUT_FILE"

chmod 600 "$OUT_FILE"
SIZE="$(du -h "$OUT_FILE" | awk '{print $1}')"
echo "[$(date -u +%FT%TZ)] Backup complete ($SIZE). Pruning backups older than ${RETENTION_DAYS} days..."

find "$BACKUP_DIR" -type f -name "dff_pg_*.sql.gz" -mtime +"$RETENTION_DAYS" -delete
echo "[$(date -u +%FT%TZ)] Done."
