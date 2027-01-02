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
4. Runs **PostgreSQL migrations `0001..0005`** (`node apps/commerce-api/dist/scripts/migrate.js --require-db`) across all **34 tables** (core commerce, growth/documents, 7-channel Marketplace Hub, and Invexa One Billing Guide v3) without seeding synthetic test data.
5. Verifies `/health` and container status.

---

## 5. Register Live Webhooks & Activate Invexa One Billing

### A. Payment & 4 Courier Webhooks
Once live on `https://api.<your-domain>`:
- **Razorpay Dashboard → Webhooks**: `https://api.<your-domain>/v1/webhooks/razorpay` (Secret = `RAZORPAY_WEBHOOK_SECRET`)
- **Blue Dart**: `https://api.<your-domain>/v1/webhooks/couriers/bluedart`
- **Delhivery**: `https://api.<your-domain>/v1/webhooks/couriers/delhivery`
- **Shiprocket**: `https://api.<your-domain>/v1/webhooks/couriers/shiprocket`
- **Shipmozo**: `https://api.<your-domain>/v1/webhooks/couriers/shipmozo`

### B. Omnichannel Marketplaces & Quick-Commerce Webhooks (7 Channels)
- **Amazon India SP-API**: `https://api.<your-domain>/v1/webhooks/marketplaces/amazon_in`
- **Flipkart Seller API**: `https://api.<your-domain>/v1/webhooks/marketplaces/flipkart`
- **Meesho Supplier API**: `https://api.<your-domain>/v1/webhooks/marketplaces/meesho`
- **Blinkit EDI**: `https://api.<your-domain>/v1/webhooks/marketplaces/blinkit`
- **Swiggy Instamart**: `https://api.<your-domain>/v1/webhooks/marketplaces/swiggy_instamart`
- **Zepto Brand Portal**: `https://api.<your-domain>/v1/webhooks/marketplaces/zepto`
- **JioMart Seller**: `https://api.<your-domain>/v1/webhooks/marketplaces/jiomart`

### C. Invexa One Billing & Unified Store+Website Reward Points (Guide v3)
1. Share your VPS static public IPv4 (`curl -4 ifconfig.me`) with the Invexa One team if IP allowlisting is enabled.
2. Add your live Invexa credentials to `.env.prod` (keeping `LOGIC_ERP_SYNC_ENABLED=false` separate from billing):
   ```dotenv
   INVEXA_BILLING_ENABLED=true
   INVEXA_URL=https://invexaretail.com/v1/channels/hooks/<YOUR_COMPANY_ID>/website
   INVEXA_KEY=<YOUR_INVEXA_SIGNING_KEY>
   ```
3. Re-run `./scripts/vps-deploy.sh` (or `./scripts/vps-deploy-host-pg.sh`), open **Admin → Payments & Finance**, click **Run Invexa SKU Check (`check`)** to verify every SKU's HSN & GST rate.
4. **Guide v3 Two-Step Rollout & Pre-Launch Test Company Verification**:
   - **Pre-Launch Test Company Check**: Once Prateek issues the Invexa One **test company ID & key**, run the sequential Guide v3 verifier (strictly one call after another, never in bulk) before switching to the live key:
     ```bash
     INVEXA_URL=https://invexaretail.com/v1/channels/hooks/<TEST_COMPANY_ID>/website \
     INVEXA_KEY=<TEST_COMPANY_KEY> \
     node apps/commerce-api/dist/scripts/invexa-test-company-verify.js --confirm-test-company
     ```
     (Add `--include-later` once Invexa One confirms Step 2 is live to verify Amazon/Flipkart Tests #13, #14, #20, #21.)
   - **Step 1 (Launch Day)**: `website`, `blinkit`, `zepto`, and `meesho` are enabled by default. Blinkit/Zepto B2B POs bill directly to the buyer company name & GSTIN (supports `-1`/`-2` split delivery parts). Reward points start at `0` on go-live day (old website balances are not migrated).
   - **Step 2 (`[LATER]`)**: `amazon` and `flipkart` stay **OFF by default** in **Finance → Invexa Channel Matrix**. Keep them OFF until Invexa One confirms Step 2 is live; then switch them ON and enter marketplace invoice number + date (or tick **We deliver it** for Flipkart self-ship `FLK` series) before clicking **Bill in Invexa One**.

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

---

## Option B: Already-Installed Host PostgreSQL + Host Nginx + Certbot

Use this option if your VPS **already runs native PostgreSQL (`systemd`) and/or Host Nginx on ports 80/443** (so there are zero port conflicts).

### B1. Create PostgreSQL User & Database on Host
```bash
sudo -u postgres psql <<'SQL'
CREATE USER dff_prod WITH PASSWORD 'REPLACE_WITH_YOUR_POSTGRES_PASSWORD';
CREATE DATABASE dff_commerce OWNER dff_prod;
GRANT ALL PRIVILEGES ON DATABASE dff_commerce TO dff_prod;
SQL
```

### B2. Allow Docker Bridge Subnet (`172.16.0.0/12`) to Reach Host PostgreSQL
1. Edit PostgreSQL config (replace `16` with your installed PG version if different):
   ```bash
   sudo nano /etc/postgresql/16/main/postgresql.conf
   # Set: listen_addresses = 'localhost,172.17.0.1'  (or '*' with ufw blocking public port 5432)
   ```
2. Allow Docker containers in `pg_hba.conf`:
   ```bash
   echo "host    dff_commerce    dff_prod    172.16.0.0/12    scram-sha-256" | sudo tee -a /etc/postgresql/16/main/pg_hba.conf
   sudo systemctl restart postgresql
   ```
3. Make sure `ufw` NEVER exposes port `5432` publicly (`sudo ufw deny 5432/tcp` + `sudo ufw allow in on docker0 to any port 5432` or allow `172.16.0.0/12` to port `5432`).

### B3. Deploy Docker App Containers (No Port 80/443/5432 Conflict)
```bash
cd /opt/dff-web
chmod +x scripts/vps-deploy-host-pg.sh
./scripts/vps-deploy-host-pg.sh
```
This binds strictly on localhost:
- Storefront → `http://127.0.0.1:3000`
- Commerce API → `http://127.0.0.1:9000`
- Admin Portal → `http://127.0.0.1:8080`

### B4. Wire Existing Host Nginx + Free Certbot SSL
```bash
sudo cp /opt/dff-web/infrastructure/docker/nginx.vps-host.conf /etc/nginx/sites-available/dff-commerce
sudo sed -i 's/dryfruitfarm.in/YOUR_REAL_DOMAIN.com/g' /etc/nginx/sites-available/dff-commerce
sudo ln -sf /etc/nginx/sites-available/dff-commerce /etc/nginx/sites-enabled/dff-commerce
sudo nginx -t && sudo systemctl reload nginx

# Issue & auto-renew free Let's Encrypt HTTPS certificates:
sudo certbot --nginx -d YOUR_REAL_DOMAIN.com -d www.YOUR_REAL_DOMAIN.com -d api.YOUR_REAL_DOMAIN.com -d admin.YOUR_REAL_DOMAIN.com
```

### B5. Host PostgreSQL Daily Backup Cron
```bash
sudo mkdir -p /var/backups/dff-postgres && sudo chown postgres:postgres /var/backups/dff-postgres
sudo -u postgres crontab -e
# Add daily 2:00 AM IST backup:
30 20 * * * pg_dump dff_commerce | gzip -9 > /var/backups/dff-postgres/dff_$(date +\%Y\%m\%d).sql.gz && find /var/backups/dff-postgres -mtime +14 -delete
```

