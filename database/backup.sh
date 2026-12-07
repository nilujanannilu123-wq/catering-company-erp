#!/bin/sh
# Daily backup of the ERP database. Example crontab (02:30 every day):
#   30 2 * * * /opt/catering-erp/database/backup.sh >> /var/log/erp-backup.log 2>&1
# Docker setup: uses the db container. Keep copies OFF the server too (cloud storage / another machine).
set -eu
BACKUP_DIR="${BACKUP_DIR:-/var/backups/catering-erp}"
KEEP_DAYS="${KEEP_DAYS:-30}"
mkdir -p "$BACKUP_DIR"
FILE="$BACKUP_DIR/catering_erp_$(date +%Y%m%d_%H%M%S).sql.gz"
docker compose exec -T db pg_dump -U postgres catering_erp | gzip > "$FILE"
find "$BACKUP_DIR" -name 'catering_erp_*.sql.gz' -mtime +"$KEEP_DAYS" -delete
echo "Backup written: $FILE"
