# VPS Deployment Guide — Docker + PostgreSQL 16 + Caddy Auto-SSL

This runbook deploys **DFFCommerce OS** (Storefront, Commerce API, Admin & Warehouse Portal, PostgreSQL 16, Redis 7, and Caddy automatic HTTPS) onto any Ubuntu 22.04 / 24.04 VPS (recommended minimum: **2 vCPU, 4 GB RAM, 40 GB SSD**, India region e.g. Mumbai / Bengaluru).

---

## 1. DNS Setup (Before Running Deploy)
Create **3 DNS `A` records** pointing to your VPS Public IPv4 address:

| Type | Host / Subdomain | Points To |
|---|---|---|
| `A` | `@` (e.g. `dryfruitfarm.in`) | `<YOUR_VPS_IP>` |
| `A` | `api` (e.g. `api.dryfruitfarm.in`) | `<YOUR_VPS_IP>` |
| `A` | `admin` (e.g. `admin.dryfruitfarm.in`) | `<YOUR_VPS_IP>` |

> Caddy automatically issues and renews free Let's Encrypt SSL certificates once DNS propagates and ports `80` / `443` are open.

---

## 2. One-Time VPS Server Setup (Ubuntu 22.04 / 24.04)

```bash
# 1. Update OS & configure firewall (SSH + HTTP/HTTPS only; PostgreSQL & Redis stay strictly private)
sudo apt-get update && sudo apt-get upgrade -y
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
sudo ufw --force enable

# 2. Install Docker Engine + Docker Compose v2 plugin
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
newgrp docker

# Verify Docker & Compose
docker --version && docker compose version
```

---

## 3. Clone Repository & Configure `.env.prod`

```bash
sudo mkdir -p /opt/dff-web && sudo chown "$USER:$USER" /opt/dff-web
git clone https://github.com/iamprateeknk-pixel/DFF_WEB.git /opt/dff-web
cd /opt/dff-web

# Create private production environment file (never committed to Git)
cp .env.vps.example .env.prod
chmod 600 .env.prod

# Generate strong random secrets for Postgres, JWT, Cookie & Tracking tokens:
echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"
echo "JWT_SECRET=$(openssl rand -hex 32)"
echo "COOKIE_SECRET=$(openssl rand -hex 32)"
echo "TRACKING_TOKEN_SECRET=$(openssl rand -hex 32)"

# Paste generated secrets, your 3 domains, Razorpay keys, and Courier keys into .env.prod
nano .env.prod
```

---

## 4. Deploy Everything in One Command

```bash
cd /opt/dff-web
chmod +x scripts/vps-deploy.sh scripts/pg-backup.sh
./scripts/vps-deploy.sh
```

What this script does automatically:
1. Validates `infrastructure/docker/docker-compose.prod.yml` against `.env.prod` (blocks if any `CHANGE_ME_` placeholders remain).
2. Builds all 3 non-root production containers (`commerce-api`, `storefront` with `NEXT_PUBLIC_API_URL`, `admin` with `VITE_API_URL`).
3. Starts **PostgreSQL 16** (with persistent Docker volume `dff_prod_pgdata`), **Redis 7**, **Commerce API**, **Storefront**, **Admin**, and **Caddy Auto-SSL**.
4. Runs **PostgreSQL migrations** (`node apps/commerce-api/dist/scripts/migrate.js`) across all 26 tables without seeding synthetic test data.
5. Verifies `/health` and container status.

---

## 5. Register Live Webhooks (Razorpay & 4 Couriers)
Once live on `https://api.<your-domain>`:
- **Razorpay Dashboard → Webhooks**: `https://api.<your-domain>/v1/webhooks/razorpay` (Secret = `RAZORPAY_WEBHOOK_SECRET`)
- **Blue Dart**: `https://api.<your-domain>/v1/webhooks/couriers/bluedart`
- **Delhivery**: `https://api.<your-domain>/v1/webhooks/couriers/delhivery`
- **Shiprocket**: `https://api.<your-domain>/v1/webhooks/couriers/shiprocket`
- **Shipmozo**: `https://api.<your-domain>/v1/webhooks/couriers/shipmozo`

---

## 6. Automated Daily PostgreSQL Backups & Restore

Schedule a daily compressed backup at **2:00 AM IST** (`20:30 UTC`) with 14-day rolling retention:

```bash
sudo mkdir -p /var/backups/dff-postgres && sudo chown "$USER:$USER" /var/backups/dff-postgres
(crontab -l 2>/dev/null; echo "30 20 * * * /opt/dff-web/scripts/pg-backup.sh >> /var/log/dff-pg-backup.log 2>&1") | crontab -
```

Test a backup manually right away:
```bash
/opt/dff-web/scripts/pg-backup.sh
ls -lh /var/backups/dff-postgres/
```

Restore from any backup file:
```bash
gunzip -c /var/backups/dff-postgres/dff_pg_<TIMESTAMP>.sql.gz | \
  docker compose -f /opt/dff-web/infrastructure/docker/docker-compose.prod.yml --env-file /opt/dff-web/.env.prod \
  exec -T postgres psql -U dff_prod -d dff_commerce
```

---

## 7. Updating Code Later (Zero-Hassle Rebuild)

```bash
cd /opt/dff-web
git pull origin main
./scripts/vps-deploy.sh
```

View live logs anytime:
```bash
docker compose -f /opt/dff-web/infrastructure/docker/docker-compose.prod.yml --env-file /opt/dff-web/.env.prod logs -f commerce-api storefront caddy
```
