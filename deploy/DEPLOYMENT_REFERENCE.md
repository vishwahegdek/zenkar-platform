# Deployment Reference

This document serves as the **Single Source of Truth** for the deployment architecture on the server (`160.250.204.219`).
**Use this file to avoid confusion between Staging and Production environments.**

---

## 🏗️ Environment Overview

| Feature | 🟡 Staging (Demo) | 🟢 Production (Live) | 🏠 Local Server (On-Prem) |
| :--- | :--- | :--- | :--- |
| **URL / Host** | [orderdemo.zenkar.in](https://orderdemo.zenkar.in) | [order.zenkar.in](https://order.zenkar.in) | `192.168.68.115` (`local-server`) |
| **Server Path** | `~/zenkar_platform_staging` | `~/zenkar_platform_production` | `~/backups/production/` |
| **Data Volume** | `zenkar_platform_staging_zenkar_db_data_demo_v3` | `zenkar_platform_production_zenkar_db_data_prod_v3` (**REAL DATA**) | Offline Cold Backups (`kuma.db` & SQL dumps) |
| **Compose File** | `deploy/staging/docker-compose.yml` | `deploy/production/docker-compose.yml` | See [LOCAL_SERVER.md](file:///home/vishwa/Projects/zenkar-platform/deploy/LOCAL_SERVER.md) |
| **Git Branch** | `master` | `master` | N/A |

> 📘 **See Also**: Full specifications for the local Raspberry Pi server, reverse SSH tunnel, cross-monitoring, and backup management are documented in [LOCAL_SERVER.md](file:///home/vishwa/Projects/zenkar-platform/deploy/LOCAL_SERVER.md).

---

## 🐳 Container & Port Registry

### 🟡 Staging Containers
| Service | Container Name | Host Port | Internal Port | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Frontend** | `zenkar-frontend-demo` | **5175** | 5173 | Proxied by Nginx (`orderdemo`) |
| **Backend** | `zenkar-backend-demo` | **3002** | 3000 | Proxied by Nginx (`orderdemo/api`) |
| **Database** | `zenkar-db-demo` | **5432** | 5432 | DB Name: `order_book` |

### 🟢 Production Containers
| Service | Container Name | Host Port | Internal Port | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Frontend** | `zenkar-frontend-prod` | **5174** | 5173 | Proxied by Nginx (`order`) |
| **Backend** | `zenkar-backend-prod` | **3001** | 3000 | **CRITICAL: Uses Real Data** |
| **Database** | `zenkar-db-prod` | **5433** | 5432 | DB Name: `order_book` |

### 👆 Fingerprint device endpoint (plain HTTP)
The port-80 server blocks of `order.zenkar.in` and `orderdemo.zenkar.in` serve `location /iclock/` → `http://localhost:<3001|3002>/api/iclock/` **without** the HTTPS redirect (the eSSL K21 Pro's ADMS push can't do HTTPS or follow redirects); everything else on port 80 still redirects. The catch-all `default` site (requests to the bare IP `160.250.204.219`) also forwards `/iclock/` to **production**, for a device configured with the IP. Originals backed up in `~/nginx-backups/` on the server. If Certbot or anyone rewrites these blocks, re-add it: see `docs/BIOMETRIC_INTEGRATION.md` → Server setup.

### 🌐 Auxiliary Services & Reverse Proxies
| Subdomain | Target / Upstream | Purpose | Config File |
| :--- | :--- | :--- | :--- |
| **files.zenkar.in** | `127.0.0.1:8082` (Reverse SSH Tunnel &rarr; Pi Filebrowser) | Local Cloud File Storage UI | `deploy/files.zenkar.in` |
| **status.zenkar.in**| `127.0.0.1:3005` (Host Network Uptime Kuma) | Cross-Server Monitoring Dashboard | `/etc/nginx/sites-available/status.zenkar.in` |

---

## 🔄 Deployment Workflows (Docker Hub)

This project uses **Docker Hub** for standardizing builds. Images are built locally and pulled on the server.

### 1️⃣ Build & Push (Local Machine)
Run this from your **Local Machine** to build images and push them to Docker Hub.
```bash
# For Staging (and to generate build artifact)
sudo ./deploy/build_and_push.sh

# For Production (Promote an existing build)
# The git SHA is automatically detected     
sudo ./deploy/promote_to_prod.sh

```

### 2️⃣ Deploy & Migrate (Remote Server)
SSH into the server and run the deployment script. usage of `sudo -E` is recommended if user is not in docker group.
```bash
# SSH into Server
ssh vishwa@160.250.204.219

# For Staging (in ~/zenkar_platform_staging)
cd ~/zenkar_platform_staging
git pull origin master
sudo -E ./deploy/deploy_remote.sh staging

# For Production (in ~/zenkar_platform_production)
cd ~/zenkar_platform_production
git pull origin master
sudo -E ./deploy/deploy_remote.sh production

```

---

## 🛠️ Scripts Reference

| Script | Location | Purpose |
| :--- | :--- | :--- |
| **Build & Push** | `deploy/build_and_push.sh` | Builds Docker images locally, tags with SHA, and pushes to Staging. |
| **Promote to Prod** | `deploy/promote_to_prod.sh` | Takes a Git SHA, retags it as Production, and pushes (No Rebuild). |
| **Deploy Remote** | `deploy/deploy_remote.sh` | Pulls code/images, backs up DB, migrates DB, and restarts containers. |
| **Restore DB** | `deploy/restore_db.sh` | Restores database from a SQL backup file. |

---

## ⚠️ Important Safety Rules
1.  **NEVER** delete `~/zenkar-platform-production/pgdata`. Thivs is the production database.
2.  **NEVER** run `docker-compose down -v` in Production (it deletes volumes).
3.  **ALWAYS** check which folder you are in (`pwd`) before running docker commands.
4.  **NEVER** hardcode secrets (API Keys, DB Passwords) in `docker-compose.yml`. Always use `.env` files. Each server environment has its own `~/zenkar_platform_<env>/.env` (mode 600, read via `env_file: ../../.env`) holding its **own `JWT_SECRET`** (since 2026-11-27, OPS-01). **Never copy the local `.env` over a server's `.env`**: that would remove its key and log everyone in with the public default. To change a value, edit that one line on the server. Backups of earlier versions are in `~/env-backups/`.