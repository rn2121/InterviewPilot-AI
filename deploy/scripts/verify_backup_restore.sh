#!/bin/sh
set -eu

# Non-destructive PostgreSQL Backup & Restore Verification Script.
# ALWAYS restores into a separate temporary database and drops only that temporary DB.
# NEVER overwrites the production database.

BACKUP_DIR="${BACKUP_DIR:-/backups}"
TEST_DB="interviewpilot_restore_verify_$(date -u +%Y%m%d%H%M%S)"

echo "[verify-backup] 1/4 Running fresh compressed backup..."
/usr/local/bin/backup_postgres.sh

LATEST_DUMP="$(ls -1t "${BACKUP_DIR}"/interviewpilot_*.dump | head -n 1)"
if [ -z "${LATEST_DUMP}" ] || [ ! -f "${LATEST_DUMP}" ]; then
  echo "[verify-backup] ERROR: No backup dump file found in ${BACKUP_DIR}"
  exit 1
fi

echo "[verify-backup] 2/4 Verifying SHA-256 checksum for ${LATEST_DUMP}..."
sha256sum -c "${LATEST_DUMP}.sha256"

echo "[verify-backup] 3/4 Creating isolated test DB '${TEST_DB}' and restoring backup..."
createdb -h "${PGHOST:-postgres}" -U "${PGUSER}" "${TEST_DB}"

cleanup() {
  echo "[verify-backup] Cleaning up temporary verification DB '${TEST_DB}'..."
  dropdb --if-exists -h "${PGHOST:-postgres}" -U "${PGUSER}" "${TEST_DB}" || true
}
trap cleanup EXIT

pg_restore --no-owner --no-privileges -h "${PGHOST:-postgres}" -U "${PGUSER}" -d "${TEST_DB}" "${LATEST_DUMP}"

echo "[verify-backup] 4/4 Verifying critical tables and Flyway history in '${TEST_DB}'..."
psql -h "${PGHOST:-postgres}" -U "${PGUSER}" -d "${TEST_DB}" -v ON_ERROR_STOP=1 <<'SQL'
SELECT 'flyway_schema_history' AS tbl, COUNT(*) AS rows FROM flyway_schema_history WHERE success = TRUE
UNION ALL SELECT 'roles', COUNT(*) FROM roles
UNION ALL SELECT 'subscription_plans', COUNT(*) FROM subscription_plans
UNION ALL SELECT 'coupons', COUNT(*) FROM coupons
UNION ALL SELECT 'aptitude_tests', COUNT(*) FROM aptitude_tests
UNION ALL SELECT 'dsa_problems', COUNT(*) FROM dsa_problems;
SQL

echo "[verify-backup] PASS: Backup, checksum, isolated restore, and table row checks succeeded."
