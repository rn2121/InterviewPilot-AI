#!/bin/sh
set -eu

BACKUP_DIR="${BACKUP_DIR:-/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/interviewpilot_${TIMESTAMP}.dump"

mkdir -p "${BACKUP_DIR}"
echo "[pg-backup] Starting compressed PostgreSQL backup -> ${OUT_FILE}"
pg_dump --format=custom --compress=9 --no-owner --no-privileges --file="${OUT_FILE}"
sha256sum "${OUT_FILE}" > "${OUT_FILE}.sha256"

echo "[pg-backup] Verifying backup archive readability..."
pg_restore --list "${OUT_FILE}" > /dev/null

echo "[pg-backup] Pruning backups older than ${RETENTION_DAYS} days..."
find "${BACKUP_DIR}" -type f \( -name "interviewpilot_*.dump" -o -name "interviewpilot_*.sha256" \) -mtime +"${RETENTION_DAYS}" -delete

echo "[pg-backup] Completed successfully: ${OUT_FILE}"
