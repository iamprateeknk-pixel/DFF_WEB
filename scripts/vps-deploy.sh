#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# DFFCommerce OS — One-Command VPS Deployment Script (Docker + PostgreSQL 16 + Caddy SSL)
# Usage:
#   chmod +x scripts/vps-deploy.sh
#   ./scripts/vps-deploy.sh            # uses .env.prod by default
#   ./scripts/vps-deploy.sh .env.stage # optional custom env file
# =============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${1:-$ROOT_DIR/.env.prod}"
COMPOSE_FILE="$ROOT_DIR/infrastructure/docker/docker-compose.prod.yml"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERROR: Environment file not found: $ENV_FILE"
  echo "Create it first:"
  echo "  cp .env.vps.example .env.prod && chmod 600 .env.prod && nano .env.prod"
  exit 1
fi

if grep -q "CHANGE_ME_" "$ENV_FILE"; then
  echo "ERROR: Found placeholder CHANGE_ME_ values in $ENV_FILE."
  echo "Replace all CHANGE_ME_ passwords/secrets before deploying to VPS."
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "ERROR: Docker is not installed. Install Docker Engine + Compose v2 first."
  exit 1
fi

echo "==> [1/4] Validating Docker Compose configuration..."
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" config --quiet

echo "==> [2/4] Building & starting PostgreSQL, Redis, API, Storefront, Admin & Caddy..."
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d --build --remove-orphans

echo "==> [3/4] Waiting for Commerce API health & verifying PostgreSQL migrations..."
for i in $(seq 1 30); do
  if docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" exec -T commerce-api \
    wget -qO- http://127.0.0.1:9000/health >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" exec -T commerce-api \
  node apps/commerce-api/dist/scripts/migrate.js --require-db

echo "==> [4/4] Verifying running container status..."
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" ps

echo ""
echo "Deployment complete! Check live health endpoints:"
# shellcheck disable=SC1090
source "$ENV_FILE"
echo "  Storefront : https://${STOREFRONT_DOMAIN}"
echo "  API Health : https://${API_DOMAIN}/health"
echo "  Admin      : https://${ADMIN_DOMAIN}"
