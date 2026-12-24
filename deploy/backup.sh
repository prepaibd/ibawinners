#!/usr/bin/env bash
# Dump the production database and keep the last 14 days.
#
# Cron on the server (daily, 03:30):
#   30 3 * * * $HOME/projects/ibawinners/deploy/backup.sh >> $HOME/backups/ibawinners.log 2>&1
#
# Set RCLONE_REMOTE (e.g. "b2:ibawinners-backups") to also copy each dump off the server.
# Restore into an EMPTY database:
#   gunzip -c FILE.sql.gz | docker exec -i ibawinners-db-1 psql -v ON_ERROR_STOP=1 -U iba -d TARGET_DB
set -euo pipefail
umask 077

CONTAINER="${DB_CONTAINER:-ibawinners-db-1}"
DIR="${BACKUP_DIR:-$HOME/backups/ibawinners}"
KEEP_DAYS="${KEEP_DAYS:-14}"

mkdir -p "$DIR"
file="$DIR/ibawinners_$(date +%Y%m%d_%H%M%S).sql.gz"
trap 'rm -f "$file.part"' EXIT

docker exec "$CONTAINER" sh -c 'pg_dump --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"' | gzip > "$file.part"
gzip -t "$file.part"
mv "$file.part" "$file"

if [ -n "${RCLONE_REMOTE:-}" ]; then
  rclone copy "$file" "$RCLONE_REMOTE"
fi

# Reached only after a good dump, so a failing backup never deletes the older ones.
find "$DIR" -name 'ibawinners_*.sql.gz' -mtime +"$KEEP_DAYS" -delete
echo "$(date '+%F %T') ok $file ($(du -h "$file" | cut -f1))"
