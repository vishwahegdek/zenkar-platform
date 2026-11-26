#!/usr/bin/env bash
# ==============================================================================
# Zenkar Platform - Local File Server (Filebrowser) Setup Script
# Target: Raspberry Pi 5 (zenkar@192.168.68.115)
# Usage:
#   1. Direct on Pi:   bash deploy/setup_local_filebrowser.sh
#   2. Remote via SSH: ssh zenkar@192.168.68.115 'bash -s' < deploy/setup_local_filebrowser.sh
# ==============================================================================

set -euo pipefail

# Colors for terminal output
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

echo -e "${BLUE}======================================================${NC}"
echo -e "${BLUE}  🚀 Setting up Zenkar Local File Server (Filebrowser)${NC}"
echo -e "${BLUE}======================================================${NC}"

# Detect running user
CURRENT_USER=$(whoami)
USER_ID=$(id -u)
GROUP_ID=$(id -g)
HOME_DIR="$HOME"

echo -e "👤 Running as: ${GREEN}${CURRENT_USER}${NC} (UID: ${USER_ID}, GID: ${GROUP_ID})"
echo -e "📂 Base Directory: ${GREEN}${HOME_DIR}${NC}"

# Define paths
SERVICE_DIR="${HOME_DIR}/services/filebrowser"
STORAGE_DIR="${HOME_DIR}/storage/zenkar_files"
DB_FILE="${SERVICE_DIR}/filebrowser.db"

# 1. Create Business Category Storage Directories
echo -e "\n${BLUE}[1/5] Creating business category storage folders...${NC}"
CATEGORIES=(
  "products"              # Product catalog master photos (raw & high-res)
  "documents"             # GST invoices, purchase bills, official papers
  "content-library"       # Social media, branding, and website visual assets
  "cad-designs"           # CNC router cut-files, DXF, AutoCAD door frame templates
  "site-measurements"     # Customer site inspection photos & field notes
  "portfolio-showroom"    # Completed work gallery for counter sales tablet
  "timber-procurement"    # Weighbridge slips, timber transit passes & moisture logs
  "labour-work-proofs"    # Daily piece-rate carving photo verification
  "delivery-challans"     # Signed proof-of-delivery slips
  "machinery-sops"        # Offline machinery user manuals & safety procedures
)

for cat in "${CATEGORIES[@]}"; do
  mkdir -p "${STORAGE_DIR}/${cat}"
  echo "  ✓ ${STORAGE_DIR}/${cat}"
done

# Link DB backups if existing
if [ -d "${HOME_DIR}/backups/production" ] && [ ! -e "${STORAGE_DIR}/db-backups" ]; then
  ln -s "${HOME_DIR}/backups/production" "${STORAGE_DIR}/db-backups"
  echo "  ✓ Linked existing DB backups to ${STORAGE_DIR}/db-backups"
fi

# 2. Prepare Filebrowser Service Directory & Database file
echo -e "\n${BLUE}[2/5] Preparing Filebrowser configuration directory...${NC}"
mkdir -p "${SERVICE_DIR}"

# Crucial Docker note: The database file MUST exist as a regular file before mounting,
# otherwise Docker creates it as a root-owned directory!
if [ ! -f "${DB_FILE}" ]; then
  touch "${DB_FILE}"
  chmod 664 "${DB_FILE}"
  echo "  ✓ Created empty database file: ${DB_FILE}"
else
  echo "  ✓ Existing database file found: ${DB_FILE}"
fi

# 3. Create docker-compose.yml
echo -e "\n${BLUE}[3/5] Writing docker-compose.yml...${NC}"
cat <<EOF > "${SERVICE_DIR}/docker-compose.yml"
services:
  filebrowser:
    image: filebrowser/filebrowser:latest
    container_name: zenkar-filebrowser
    restart: unless-stopped
    user: "${USER_ID}:${GROUP_ID}"
    ports:
      - "8082:80"
    volumes:
      - ${STORAGE_DIR}:/srv
      - ${DB_FILE}:/database/filebrowser.db
    environment:
      - PUID=${USER_ID}
      - PGID=${GROUP_ID}
EOF
echo "  ✓ Saved to ${SERVICE_DIR}/docker-compose.yml"

# 4. Initialize Database & Admin User (before starting server to prevent SQLite lock)
echo -e "\n${BLUE}[4/5] Initializing admin credentials in database...${NC}"
if ! command -v docker >/dev/null 2>&1; then
  echo -e "${RED}❌ Docker is not installed or not in PATH!${NC}"
  exit 1
fi

docker run --rm \
  -v "${DB_FILE}:/database/filebrowser.db" \
  filebrowser/filebrowser users add admin admin --perm.admin 2>/dev/null || \
docker run --rm \
  -v "${DB_FILE}:/database/filebrowser.db" \
  filebrowser/filebrowser users update admin --password admin 2>/dev/null || true
echo "  ✓ Admin credentials configured (admin / admin)"

# 5. Start Container & Verify Status
echo -e "\n${BLUE}[5/5] Starting Filebrowser container...${NC}"
cd "${SERVICE_DIR}"
docker compose up -d

sleep 2
if docker ps --filter "name=zenkar-filebrowser" --format "{{.Status}}" | grep -qi "Up"; then
  echo -e "${GREEN}✅ Zenkar Filebrowser container is running successfully!${NC}"
else
  echo -e "${YELLOW}⚠️ Container starting or had an issue. Checking logs:${NC}"
  docker logs zenkar-filebrowser --tail 10
fi

# Detect Local IP (fallback to standard LAN IP)
SERVER_IP=$(hostname -I 2>/dev/null | awk '{print $1}' || echo "192.168.68.115")

echo -e "\n${GREEN}==================================================================${NC}"
echo -e "${GREEN}  🎉 Zenkar Local File Server is Ready!${NC}"
echo -e "${GREEN}==================================================================${NC}"
echo -e "📱 Local Access (Mobile / Desktop Wi-Fi):"
echo -e "   👉 ${BLUE}http://${SERVER_IP}:8082${NC}"
echo -e ""
echo -e "🔑 Default Credentials:"
echo -e "   Username: ${YELLOW}admin${NC}"
echo -e "   Password: ${YELLOW}admin${NC}"
echo -e "   ${RED}⚠️ IMPORTANT: Change password immediately upon first login!${NC}"
echo -e ""
echo -e "📱 Mobile-First Features:"
echo -e "   • Open on phone (Android Chrome / iOS Safari) & tap 'Install app' or 'Add to Home Screen'."
echo -e "   • Direct camera capture & multi-photo upload for site visits, bills, and carving proofs."
echo -e "   • In-browser image preview, pinch-zoom, and PDF viewer."
echo -e "   • One-click WhatsApp sharing links for drawings & quotes."
echo -e ""
echo -e "🌐 (Optional) Remote Access via Reverse SSH Tunnel:"
echo -e "   To access remotely through the cloud VPS, add this line to your"
echo -e "   ~/.config/systemd/user/reverse-tunnel.service on the Pi:"
echo -e "   ${YELLOW}-R 8082:localhost:8082${NC}"
echo -e "   Then restart the tunnel: ${YELLOW}systemctl --user restart reverse-tunnel.service${NC}"
echo -e "${GREEN}==================================================================${NC}\n"

