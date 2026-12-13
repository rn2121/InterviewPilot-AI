# Local macOS Setup Guide (No Docker Required)

Docker is **strictly optional** for InterviewPilot AI local development. The recommended local workflow runs directly against a native **PostgreSQL 16** installation on macOS, executes all **Flyway migrations (`V1`–`V17`)** with Hibernate `ddl-auto=validate`, and gracefully uses bounded in-memory fallbacks when **Redis** is not installed locally.

> Normal local development always uses real PostgreSQL — never silently falls back to H2.

---

## Prerequisites (macOS)
- **Homebrew** (`brew --version`)
- **Java 21** (`brew install openjdk@21`)
- **Maven 3.9+** (`brew install maven`)
- **Node.js 20+** & **npm 10+** (`brew install node@20`)

---

## Step 1 — Install and Start PostgreSQL 16 via Homebrew

```bash
brew install postgresql@16
brew services start postgresql@16

# Add PostgreSQL 16 binaries (`psql`, `createdb`, `pg_isready`) to your shell PATH:
echo 'export PATH="/opt/homebrew/opt/postgresql@16/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc

# Verify PostgreSQL is accepting connections on localhost:5432:
pg_isready -h localhost -p 5432
```

---

## Step 2 — Create the Local Development Role & Database

```bash
# Create the development role (change password if desired and match DB_PASSWORD below):
psql postgres -c "CREATE ROLE interviewpilot WITH LOGIN PASSWORD 'interviewpilot_dev';"

# Create the development database owned by that role:
createdb -O interviewpilot interviewpilot

# Verify connection:
PGPASSWORD=interviewpilot_dev psql -h localhost -U interviewpilot -d interviewpilot -c "SELECT version();"
```

---

## Step 3 — Configure Environment Variables

### Backend
Copy the template (never commit `.env` files):
```bash
cp backend/.env.example backend/.env
```
Or export directly in your terminal:
```bash
export SPRING_PROFILES_ACTIVE=local
export DB_HOST=localhost
export DB_PORT=5432
export DB_NAME=interviewpilot
export DB_USERNAME=interviewpilot
export DB_PASSWORD=interviewpilot_dev
# Redis is optional in `local` profile (graceful local in-memory fallback is active by default):
export APP_REDIS_ENABLED=false
export APP_CACHE_TYPE=simple
```

### Frontend
```bash
cp .env.example .env.local
# Default backend URL is http://localhost:8080 (VITE_API_BASE_URL=http://localhost:8080)
```

---

## Step 4 — Start the Spring Boot Backend (No Docker)

```bash
# Load backend/.env if you edited it:
set -a && source backend/.env && set +a

# Start backend with the native PostgreSQL `local` profile:
mvn -f backend/pom.xml spring-boot:run -Dspring-boot.run.profiles=local
```

On first boot:
- Flyway automatically applies migrations `V1` through `V17` against your local PostgreSQL database.
- Hibernate validates every JPA entity against the migrated PostgreSQL schema (`ddl-auto: validate`).
- `LocalStartupValidator` prints a one-line startup confirmation showing the PostgreSQL version and Redis mode.
- If PostgreSQL is stopped, unreachable, missing the database, or credentials are wrong, `DatabaseStartupFailureAnalyzer` fails fast (~5s) with actionable recovery commands and never exposes your password.

Verify health & API docs:
```bash
curl -s http://localhost:8080/actuator/health
# Expected: {"status":"UP", ...}
# Swagger UI: http://localhost:8080/swagger-ui.html
```

---

## Step 5 — Start the React Frontend

In a second terminal:
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

---

## Optional — Enable Native Local Redis (No Docker)

Redis is **not required** for local development (`local` profile uses bounded in-memory rate limiting and Spring `simple` caching when `APP_REDIS_ENABLED=false`). If you want to test distributed Redis rate limiting and Redis catalog caching locally without Docker:

```bash
brew install redis
brew services start redis
redis-cli ping  # Expected: PONG

# Restart backend with Redis enabled:
export APP_REDIS_ENABLED=true
export APP_CACHE_TYPE=redis
mvn -f backend/pom.xml spring-boot:run -Dspring-boot.run.profiles=local
```

---

## Optional — Docker Compose Convenience

Developers who prefer containers can still run PostgreSQL + Redis via Docker Compose:
```bash
docker compose up -d postgres redis
export APP_REDIS_ENABLED=true
export APP_CACHE_TYPE=redis
mvn -f backend/pom.xml spring-boot:run -Dspring-boot.run.profiles=local
```
Production configuration remains strictly isolated in `application-prod.yml` and `docker-compose.prod.yml`.
