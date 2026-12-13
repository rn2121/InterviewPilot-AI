#!/bin/sh
set -eu

# Static + Live Production Configuration Validator for InterviewPilot AI
echo "=== 1. Shell Script Syntax Validation (sh -n) ==="
for script in deploy/scripts/*.sh; do
  sh -n "$script"
  echo "  PASS: $script"
done

echo "=== 2. Required Deployment Files Presence ==="
for f in \
  docker-compose.prod.yml \
  docker-compose.yml \
  frontend/Dockerfile \
  backend/Dockerfile \
  deploy/nginx/default.conf \
  deploy/nginx/default-tls.conf \
  deploy/nginx/shared_locations.inc \
  .env.production.example \
  frontend/playwright.config.ts \
  frontend/e2e/full-saas-journeys.spec.ts; do
  [ -f "$f" ] || { echo "  FAIL: Missing $f"; exit 1; }
  echo "  PASS: $f"
done

echo "=== 3. Security Invariants Check ==="
# Ensure PostgreSQL and Redis have NO public host ports in docker-compose.prod.yml
python3 - <<'PY'
import re, pathlib, sys

prod = pathlib.Path("docker-compose.prod.yml").read_text()
# Extract postgres and redis blocks cleanly
def block(name):
    m = re.search(rf"^  {name}:\n((?:    .*\n|\n)*)", prod, re.M)
    assert m, f"Service {name} missing"
    return m.group(1)

pg = block("postgres")
redis = block("redis")
backend = block("backend")
frontend = block("frontend")

assert "ports:" not in pg, "CRITICAL: postgres must NOT publish public host ports in prod!"
assert "expose:" in pg and '"5432"' in pg, "postgres must expose 5432 internally"
assert "ports:" not in redis, "CRITICAL: redis must NOT publish public host ports in prod!"
assert "--requirepass" in redis, "CRITICAL: redis must enforce --requirepass in prod!"
assert "REDISCLI_AUTH" in redis, "redis healthcheck must use REDISCLI_AUTH (not CLI -a flag)"
assert "SPRING_PROFILES_ACTIVE: prod" in backend, "backend must run with prod profile"
assert "healthcheck:" in pg and "healthcheck:" in redis and "healthcheck:" in backend and "healthcheck:" in frontend, "All 4 core services must define healthchecks"

# Verify every backend env placeholder in application.yml is accounted for in docker-compose.prod.yml
# (excluding nested datasource fallback tokens superseded by explicit SPRING_DATASOURCE_* variables)
app_yml = pathlib.Path("backend/src/main/resources/application.yml").read_text()
app_vars = set(re.findall(r"\$\{([A-Z0-9_]+)", app_yml))
datasource_fallbacks = {"DB_HOST", "DB_PORT", "DB_NAME", "DB_USERNAME", "DB_PASSWORD", "POSTGRES_DB", "POSTGRES_USER", "POSTGRES_PASSWORD"}
prod_vars = set(re.findall(r"\b([A-Z][A-Z0-9_]+):", backend))
missing = sorted((app_vars - datasource_fallbacks) - prod_vars)
assert not missing, f"Missing backend env mappings in docker-compose.prod.yml: {missing}"

# Verify Nginx snippets referenced exist
nginx_http = pathlib.Path("deploy/nginx/default.conf").read_text()
nginx_tls = pathlib.Path("deploy/nginx/default-tls.conf").read_text()
nginx_shared = pathlib.Path("deploy/nginx/shared_locations.inc").read_text()
assert "include /etc/nginx/snippets/shared_locations.inc;" in nginx_http
assert "include /etc/nginx/snippets/shared_locations.inc;" in nginx_tls
assert "return 301 https://$host$request_uri;" in nginx_tls
assert "TLSv1.2 TLSv1.3" in nginx_tls
assert "proxy_set_header Upgrade $http_upgrade;" in nginx_shared
assert "location /api/" in nginx_shared
assert "location /ws/" in nginx_shared
assert "try_files $uri $uri/ /index.html;" in nginx_shared
assert "Strict-Transport-Security" in nginx_shared

print("  PASS: All 100% of application.yml env vars mapped in docker-compose.prod.yml")
print("  PASS: PostgreSQL & Redis internal-only (zero public ports), Redis AUTH enforced")
print("  PASS: All 4 core services define healthchecks")
print("  PASS: Nginx HTTP, Direct TLS 1.2/1.3, 301 redirect, /api, /ws, SPA & security headers verified")
PY

echo "=== 4. Docker Compose Live Config Validation ==="
if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  docker compose -f docker-compose.prod.yml --env-file .env.production.example config --quiet
  echo "  PASS: docker compose config validated cleanly"
else
  echo "  SKIPPED: docker compose plugin not available in this environment (run 'docker compose -f docker-compose.prod.yml --env-file .env.production config' on staging host)"
fi
