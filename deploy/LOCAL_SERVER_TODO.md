# 📋 Local Server (Raspberry Pi 5) — Roadmap & Implementation Plan

This document serves as the **Single Source of Truth** for the on-premise local server (`192.168.68.115`, hostname `zenkar`) storage architecture, active file server deployment, business use cases, and long-term edge-cached S3 roadmap.

---

## 🎯 Active Phase: Lightweight File Server & Mobile-First UI

### 1. Engine Selection: Filebrowser
For immediate use as a simple, high-performance file server with an out-of-the-box UI, **[Filebrowser](https://filebrowser.org/)** is deployed in Docker on the Pi 5:
* **Ultra-Lightweight**: Written in Go; runs as a single binary consuming only **~15–25 MB RAM** (ideal for the Pi 5 alongside Uptime Kuma and backups).
* **Mobile-First Responsive Touch UI**: Clean web interface optimized for Android Chrome and mobile browsers with direct camera/gallery upload, pinch-to-zoom image viewer, audio/video streaming, and native PDF reader.
* **Native Filesystem**: Files remain plain, standard directories on the host filesystem (`/home/zenkar/storage/zenkar_files`). No proprietary database blob locks; directly accessible via standard Linux CLI, bash scripts, and rsync.
* **One-Click WhatsApp Sharing**: Generate instant temporary public share links (with optional password protection or expiry) to send cut-sheets, drawings, or quotes directly to clients or carpenters via WhatsApp.
* **User & Role Management**: Multi-user accounts with granular read/write permissions per folder (e.g. `admin`, `workshop`, `sales`).

### 2. Complete Directory Structure
```bash
/home/zenkar/storage/zenkar_files/
├── 📸 products/              # Product catalog master photos (raw & high-res)
├── 📄 documents/             # GST invoices, purchase bills, official papers
├── 🎨 content-library/       # Social media, branding, and website visual assets
├── 📐 cad-designs/           # CNC router cut-files, DXF, AutoCAD door frame templates
├── 🏗️ site-measurements/     # Customer site inspection photos & field notes
├── 🏛️ portfolio-showroom/    # Completed work gallery for counter sales tablet
├── 🌲 timber-procurement/    # Weighbridge slips, timber transit passes & moisture logs
├── 🔨 labour-work-proofs/    # Daily piece-rate carving photo verification
├── 🚚 delivery-challans/     # Signed proof-of-delivery slips
├── 🛡️ machinery-sops/        # Offline machinery user manuals & safety procedures
└── 💾 db-backups/            # Offline daily PostgreSQL dumps (linked from ~/backups/)
```

### 3. Docker Compose Setup on Pi 5
Path on Pi: `~/services/filebrowser/docker-compose.yml`

```yaml
services:
  filebrowser:
    image: filebrowser/filebrowser:latest
    container_name: zenkar-filebrowser
    restart: unless-stopped
    user: "1000:1000"
    ports:
      - "8082:80"
    volumes:
      - /home/zenkar/storage/zenkar_files:/srv
      - /home/zenkar/services/filebrowser/filebrowser.db:/database/filebrowser.db
      - /home/zenkar/services/filebrowser/settings.json:/config/settings.json
    environment:
      - PUID=1000
      - PGID=1000
```

#### Initialization Commands on Local Server
```bash
# 1. Create directories
mkdir -p ~/services/filebrowser
mkdir -p ~/storage/zenkar_files/{products,documents,content-library,cad-designs,site-measurements,portfolio-showroom,timber-procurement,labour-work-proofs,delivery-challans,machinery-sops}

# 2. Touch database file before container startup
touch ~/services/filebrowser/filebrowser.db

# 3. Start container
cd ~/services/filebrowser && docker compose up -d
```

* **Local LAN URL**: `http://192.168.68.115:8082`
* **Login**: `admin` with the password set during setup (Filebrowser needs at least 12 characters). Not stored in git; change it after first login.
* **Remote Access via Reverse SSH Tunnel**: Add `-R 8082:localhost:8082` to `~/.config/systemd/user/reverse-tunnel.service` on the Pi to access the UI securely via the cloud VPS (`127.0.0.1:8082`).

---

## 💡 High-Value Use Cases Tailored for Zenkar Platform

### 1. 📐 CNC & Carpentry Design Library (CAD / DXF / Cut-Lists)
* **What**: Vector files for CNC router carving patterns (pooja room door designs, floral and geometric carvings), AutoCAD door/window frame cross-sections, and standardized bee-box cutting templates.
* **📱 Mobile-First Workflow**: Workshop supervisors and machine operators open drawings and dimensional specs directly on their phone or tablet next to the spindle moulder or CNC machine, eliminating printed paper confusion.

### 2. 🏗️ Customer Site Measurements & Inspection Photos
* **What**: Photographic records of rough wall openings, lintel levels, flooring clearances, and custom carpentry spaces taken before production begins.
* **📱 Mobile-First Workflow**: Field staff or sales reps take photos on their phone at the customer's site and upload them directly into the designated order folder (e.g., `site-measurements/ORD-1042/`) with zero cable transfers.

### 3. 🏛️ Showroom Portfolio & Completed Work Gallery
* **What**: High-resolution gallery of finished teak wood doors, window frames, polished bee boxes, and custom furniture installations.
* **📱 Mobile-First Workflow**: Counter sales staff use a mobile phone or showroom tablet to showcase past finished work to walk-in clients during negotiations without relying on slow internet or personal phone galleries.

### 4. 🌲 Timber Procurement, Transit Passes & Mill Weighbridge Slips
* **What**: Forest department transit passes (Form IV / transit permits), sawmill wood log purchase invoices, truck weighbridge slips, and timber moisture meter logs.
* **📱 Mobile-First Workflow**: When a timber truck arrives at the yard, staff snap a picture of the physical paper slip on their phone for instant record-keeping before the lorry departs.

### 5. 🔨 Artisan Piece-Rate & Carving Labour Proofs
* **What**: Daily photographic proof of hand-carved wood panels and assembled boxes before disbursing piece-rate wages.
* **📱 Mobile-First Workflow**: Supervisors take a quick photo of the finished piece to attach to the carpenter's daily labour work log in Zenkar, eliminating disputes over piecework completion and quality.

### 6. 🚚 Signed Delivery Challans & Dispatch Slips
* **What**: Physical receipts signed by customers upon site delivery or counter pickup.
* **📱 Mobile-First Workflow**: Delivery drivers photograph the customer's physical signature on the delivery challan right at the doorstep, creating an instant audit trail.

### 7. 🛡️ Offline Machinery SOPs & Safety Manuals
* **What**: PDF user manuals, blade changing guides, and safety procedures for wood planers, spindle moulders, and band saws.
* **📱 Mobile-First Workflow**: Instantly accessible on local LAN Wi-Fi even during external internet outages.

### 8. 💾 Database Cold Snapshots & System Backups Archive
* **What**: Visual interface to browse, inspect, and download the daily production database snapshots (`order_book` `.sql.gz`) stored in `/home/zenkar/backups/production/`.

---

## 🚀 Future Phase: "Edge-Cached Local S3" Architecture

When the Zenkar ERP platform scales and requires programmatic S3 API integration for automated uploads from the NestJS backend:

### 1. Architectural Diagram
```
┌────────────────────────────────────────────────────────┐
│               📱 Mobile / Web Clients                  │
└──────────────────────────┬─────────────────────────────┘
                           │ HTTPS (Fast CDN / Edge)
                           ▼
┌────────────────────────────────────────────────────────┐
│          ☁️ Cloud VPS (160.250.204.219)                │
│                                                        │
│   • Nginx Reverse Proxy (storage.zenkar.in)            │
│   • Nginx Proxy Cache (RAM / NVMe SSD cache)           │
│     (Caches thumbnails & 1200px WebP images locally)   │
│   • NestJS Backend (order.zenkar.in/api)               │
└──────────────────────────┬─────────────────────────────┘
                           │ Reverse Tunnel (SSH or Cloudflare)
                           ▼
┌────────────────────────────────────────────────────────┐
│      🏠 Local Server - Raspberry Pi 5 (zenkar)         │
│                                                        │
│   • MinIO Object Storage (S3-Compatible, in Docker)    │
│   • Storage Pool: NVMe HAT or USB 3.2 External SSD     │
│   • Bucket: `zenkar-media` (Raw high-res, WebP, CAD)   │
└────────────────────────────────────────────────────────┘
```

### 2. MinIO Pi 5 Docker Compose (`~/services/minio/docker-compose.yml`)
```yaml
services:
  minio:
    image: minio/minio:latest
    container_name: minio
    restart: unless-stopped
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: zenkar_admin
      MINIO_ROOT_PASSWORD: ${MINIO_SECRET_PASSWORD}
    volumes:
      - /mnt/storage/minio_data:/data
    ports:
      - "127.0.0.1:9000:9000"   # S3 API
      - "127.0.0.1:9001:9001"   # Admin Console
```

### 3. Cloud VPS Nginx Edge Caching Configuration
Configured on Cloud VPS (`160.250.204.219`) at `/etc/nginx/conf.d/storage_cache.conf`:

```nginx
proxy_cache_path /var/cache/nginx/zenkar_storage
                 levels=1:2
                 keys_zone=storage_cache:50m
                 max_size=20g
                 inactive=30d
                 use_temp_path=off;

server {
    server_name storage.zenkar.in;

    location /zenkar-media/ {
        # Proxy to Local MinIO via SSH tunnel or internal network
        proxy_pass http://127.0.0.1:9000;
        
        # Cache configuration
        proxy_cache storage_cache;
        proxy_cache_valid 200 30d;
        proxy_cache_use_stale error timeout updating http_500 http_502 http_503;
        add_header X-Cache-Status $upstream_cache_status;

        # Client-side mobile caching
        expires 30d;
        add_header Cache-Control "public, no-transform, immutable";
    }
}
```

* **Cache MISS**: Fetches the image from the Raspberry Pi MinIO bucket and stores it in NVMe cache on the cloud VPS.
* **Cache HIT**: Served directly from the VPS at multi-gigabit speeds (<20ms latency on phones), saving home broadband bandwidth.

### 4. NestJS Backend Integration (`UploadsService`)
Process sharp buffers in memory and upload directly to MinIO using `@aws-sdk/client-s3`:

```typescript
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';

const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT || 'http://127.0.0.1:9000',
  region: 'us-east-1',
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY,
    secretAccessKey: process.env.S3_SECRET_KEY,
  },
  forcePathStyle: true, // Required for MinIO
});

// Uploading thumb / opt / raw:
await s3.send(new PutObjectCommand({
  Bucket: 'zenkar-media',
  Key: thumbFilename,
  Body: thumbBuffer,
  ContentType: 'image/webp',
}));
```

### 5. Pi 5 Hardware & Reliability Recommendations
| Component | Recommendation | Why |
| :--- | :--- | :--- |
| **Storage Medium** | **NVMe M.2 HAT** or **USB 3.2 External SSD** | Avoid MicroSD for active storage; SD cards wear out and bottleneck concurrent I/O. |
| **Power Supply** | Official 27W USB-C (5.1V / 5A) | Ensures sufficient current to NVMe HAT or external SSD under peak write load. |
| **Local Redundancy** | Nightly backup to external USB drive or Rclone sync to Backblaze B2/Google Drive | Protects against local drive hardware failure. |
| **Power Outage Protection** | Mini DC UPS (12V/5V battery backup) | Keeps the Pi and Wi-Fi router running during brief power cuts so the tunnel never drops. |

---

## 📋 Comprehensive Implementation Checklist

### Phase 1: Simple File Server (Completed)
- [x] Create folder structure on Pi: `~/storage/zenkar_files/{products,documents,...}`
- [x] Deploy Filebrowser container (`docker compose up -d`) on port `8082`
- [x] Add `-R 8082:localhost:8082` to `reverse-tunnel.service` on Pi
- [x] Configure Cloud VPS Nginx reverse proxy with SSL for `https://files.zenkar.in`
- [x] Decommission legacy Dolbiner services and clean up default vhost routing
- [x] Test mobile responsiveness, camera upload, and PDF viewing over public HTTPS
- [ ] Configure workshop & sales user accounts with folder restrictions (Optional)

### Phase 2: Edge-Cached S3 Object Storage (Future)
- [ ] Connect NVMe SSD / external storage pool to Pi 5
- [ ] Deploy MinIO container on Pi 5 (ports `9000` / `9001`)
- [ ] Forward S3 port `9000` over reverse SSH tunnel to Cloud VPS (`127.0.0.1:9000`)
- [ ] Configure Nginx edge cache `/var/cache/nginx/zenkar_storage` on Cloud VPS
- [ ] Update `UploadsService` in NestJS with S3 SDK driver and fallback logic
- [ ] Set up automated nightly rclone off-site sync
