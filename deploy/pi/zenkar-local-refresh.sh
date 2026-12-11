#!/usr/bin/env bash
# Reload the read-only local Zenkar copy (http://<pi>:8090) from the newest good backup.
# Called by zenkar-db-backup.sh after each successful backup; safe to run by hand.
set -euo pipefail
f=${1:-$(ls -1t /home/zenkar/backups/production/auto_production_*.sql.gz | head -1)}
db="docker exec -i zenkar-local-db psql -q -v ON_ERROR_STOP=1 -U postgres"
# Load into a fresh database first; the live copy is only replaced if this succeeds.
$db -d postgres -c "DROP DATABASE IF EXISTS order_book_new;" -c "CREATE DATABASE order_book_new;"
gzip -dc "$f" | $db -d order_book_new > /dev/null
$db -d postgres -c "ALTER DATABASE order_book_new SET default_transaction_read_only = on;"
docker stop zenkar-local-backend > /dev/null
$db -d postgres -c "DROP DATABASE IF EXISTS order_book WITH (FORCE);" -c "ALTER DATABASE order_book_new RENAME TO order_book;"
docker start zenkar-local-backend > /dev/null
echo "$(date '+%F %T') local copy refreshed from $(basename "$f")" >> /home/zenkar/backups/production/backup.log
