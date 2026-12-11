#!/usr/bin/env bash
# Zenkar production DB backup, pulled from the cloud server to this Pi.
#
# Runs every minute (systemd user timer). It only actually dumps when the newest
# good backup is older than MAX_AGE_MIN, so while the server is down it keeps
# trying every minute and grabs a copy the moment the server answers.
#
# A backup counts as good only if: gzip is intact, pg_dump's "dump complete"
# footer is present, and it is not suspiciously small. Bad/partial files are
# deleted, never kept as the newest copy.
set -uo pipefail

SERVER="vishwa@160.250.204.219"
KEY="/home/zenkar/.ssh/id_ed25519"
DIR="/home/zenkar/backups/production"
LOG="$DIR/backup.log"
MAX_AGE_MIN=60           # take a new backup every hour
KEEP_DAYS=30             # delete automatic backups older than this...
KEEP_MIN_COUNT=20        # ...but always keep at least this many newest ones
MIN_BYTES=1000000        # uncompressed dump must be at least ~1 MB (prod is ~3 MB)

mkdir -p "$DIR"
exec 9>"$DIR/.lock"
flock -n 9 || exit 0     # previous run still going

log() { echo "$(date '+%F %T') $*" >> "$LOG"; }

# Fresh enough already? Then nothing to do.
newest=$(ls -1t "$DIR"/auto_production_*.sql.gz 2>/dev/null | head -1)
if [[ -n "$newest" ]] && [[ -z $(find "$newest" -mmin +"$MAX_AGE_MIN") ]]; then
  exit 0
fi

ts=$(date +%Y%m%d_%H%M%S)
tmp="$DIR/.partial_$ts.sql.gz"
out="$DIR/auto_production_$ts.sql.gz"

timeout 300 ssh -i "$KEY" -o BatchMode=yes -o ConnectTimeout=8 \
    -o ServerAliveInterval=10 -o ServerAliveCountMax=3 "$SERVER" \
    'sudo -n docker exec zenkar-db-prod sh -c "pg_dump -U \"\$POSTGRES_USER\" \"\$POSTGRES_DB\""' \
    2>>"$DIR/.last_error" | gzip > "$tmp"
rc=("${PIPESTATUS[@]}")

if [[ ${rc[0]} -ne 0 ]]; then
  # Unreachable / timed out: log at most once an hour so the log stays short.
  last_fail=$(stat -c %Y "$DIR/.last_fail_logged" 2>/dev/null || echo 0)
  if (( $(date +%s) - last_fail > 3600 )); then
    log "FAIL ssh/pg_dump exit ${rc[0]}: $(tail -c 300 "$DIR/.last_error" | tr '\n' ' ')"
    touch "$DIR/.last_fail_logged"
  fi
  rm -f "$tmp" "$DIR/.last_error"
  exit 1
fi
rm -f "$DIR/.last_error"

size=$(gzip -dc "$tmp" 2>/dev/null | wc -c)
if ! gzip -t "$tmp" 2>/dev/null \
   || ! gzip -dc "$tmp" | tail -n 5 | grep -q "PostgreSQL database dump complete" \
   || (( size < MIN_BYTES )); then
  log "BAD dump discarded (uncompressed $size bytes, incomplete or corrupt)"
  rm -f "$tmp"
  exit 1
fi

mv "$tmp" "$out"
rm -f "$DIR/.last_fail_logged"
orders=$(gzip -dc "$out" | awk '/^COPY public.orders /{f=1;next} f&&/^\\\.$/{exit} f{n++} END{print n+0}')
log "OK $(basename "$out") uncompressed=${size}B orders=$orders"

# Keep the read-only local copy (http://<pi>:8090) in step with the newest backup.
if [[ -x /home/zenkar/bin/zenkar-local-refresh.sh ]]; then
  /home/zenkar/bin/zenkar-local-refresh.sh "$out" >> "$LOG" 2>&1 || log "local copy refresh FAILED"
fi

# Retention: only touches auto_* files; manual backups are never deleted.
mapfile -t all < <(ls -1t "$DIR"/auto_production_*.sql.gz 2>/dev/null)
for f in "${all[@]:$KEEP_MIN_COUNT}"; do
  [[ -n $(find "$f" -mtime +"$KEEP_DAYS") ]] && rm -f "$f" && log "pruned $(basename "$f")"
done
rm -f "$DIR"/.partial_* 2>/dev/null
tail -n 2000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
exit 0
