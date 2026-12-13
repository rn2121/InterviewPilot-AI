#!/bin/sh
set -eu

# Turnkey Staging Deployment & Verification Runner for InterviewPilot AI
# Run on a Docker-enabled staging host once `.env.production` is populated.

ENV_FILE="${1:-.env.production}"

if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: $ENV_FILE not found. Copy .env.production.example -> $ENV_FILE and fill real staging values."
  exit 1
fi

command -v docker >/dev/null 2>&1 || { echo "BLOCKED: docker is not installed."; exit 1; }

echo "=== Step 1: Validate Production Config & Docker Compose ==="
./deploy/scripts/validate_prod_config.sh
docker compose -f docker-compose.prod.yml --env-file "$ENV_FILE" config --quiet

echo "=== Step 2: Run Native PostgreSQL 16 Testcontainers Verification ==="
mvn -B -f backend/pom.xml test -Dtest=PostgresTestcontainersIT

echo "=== Step 3: Build & Start Full Staging Stack (PostgreSQL 16, Redis 7, Backend, Nginx, Backup) ==="
docker compose -f docker-compose.prod.yml --env-file "$ENV_FILE" up -d --build

echo "=== Step 4: Verify Container Health, Flyway History & Redis AUTH ==="
docker compose -f docker-compose.prod.yml --env-file "$ENV_FILE" ps
set -a
# shellcheck disable=SC1090
. "./$ENV_FILE"
set +a

docker exec interviewpilot-prod-postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -c "SELECT version, description, success, installed_on FROM flyway_schema_history ORDER BY installed_rank;"

docker exec -e REDISCLI_AUTH="$REDIS_PASSWORD" interviewpilot-prod-redis redis-cli ping

echo "=== Step 5: Verify Database Persistence Across Container Restart ==="
docker compose -f docker-compose.prod.yml --env-file "$ENV_FILE" restart postgres
sleep 5
docker exec interviewpilot-prod-postgres pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"

echo "=== Step 6: Run Non-Destructive Backup & Isolated DB Restore Verification ==="
docker exec -i interviewpilot-prod-pg-backup sh < deploy/scripts/verify_backup_restore.sh

echo "=== Step 7: Verify HTTP Health Endpoint ==="
curl -fsS "http://127.0.0.1:${HTTP_PORT:-80}/healthz"
curl -fsS "http://127.0.0.1:${HTTP_PORT:-80}/api/health"

echo "=== Step 8: Run Playwright Browser E2E Suite ==="
PLAYWRIGHT_BASE_URL="${PLAYWRIGHT_BASE_URL:-http://127.0.0.1:${HTTP_PORT:-80}}" npm --prefix frontend run test:e2e

echo "=== STAGING DEPLOYMENT & VERIFICATION COMPLETED ==="
