#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# DFFCommerce OS — VPS Deploy Script for Already-Installed Host PostgreSQL + Host Nginx
# Usage:
#   chmod +x scripts/vps-deploy-host-pg.sh
#   ./scripts/vps-deploy-host-pg.sh
# =============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${1:-$ROOT_DIR/.env.prod}"
COMPOSE_FILE="$ROOT_DIR/infrastructure/docker/docker-compose.vps-host-pg-nginx.yml"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERROR: Environment file not found: $ENV_FILE"
  echo "Create it first: cp .env.vps.example .env.prod && chmod 600 .env.prod && nano .env.prod"
  exit 1
fi

if grep -q "CHANGE_ME_" "$ENV_FILE"; then
  echo "ERROR: Replace all CHANGE_ME_ placeholders in $ENV_FILE before deploying."
  exit 1
fi

echo "==> [1/4] Validating Host-PostgreSQL + Host-Nginx Compose file..."
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" config --quiet

echo "==> [2/4] Building & starting Redis, Commerce API (:9000), Storefront (:3000) & Admin (:8080)..."
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d --build --remove-orphans

echo "==> [3/4] Waiting for Commerce API health & applying PostgreSQL migrations on Host DB..."
for i in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:9000/health >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" exec -T commerce-api \
  node apps/commerce-api/dist/scripts/migrate.js --require-db

echo "==> [4/4] Verifying local upstream listeners for Host Nginx..."
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" ps
curl -fsS http://127.0.0.1:9000/health && echo ""
echo "Local upstreams ready: Storefront http://127.0.0.1:3000 | API http://127.0.0.1:9000 | Admin http://127.0.0.1:8080"
