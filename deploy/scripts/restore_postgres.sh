#!/bin/sh
set -eu

if [ $# -lt 1 ]; then
  echo "Usage: $0 <path-to-backup.dump>"
  exit 1
fi

DUMP_FILE="$1"
if [ ! -f "${DUMP_FILE}" ]; then
  echo "Backup file not found: ${DUMP_FILE}"
  exit 1
fi

if [ -f "${DUMP_FILE}.sha256" ]; then
  echo "[pg-restore] Verifying SHA-256 integrity..."
  sha256sum -c "${DUMP_FILE}.sha256"
fi

echo "[pg-restore] Restoring ${DUMP_FILE} into ${PGDATABASE} on ${PGHOST:-localhost}..."
pg_restore --clean --if-exists --no-owner --no-privileges --dbname="${PGDATABASE}" "${DUMP_FILE}"
echo "[pg-restore] Restore completed cleanly."
