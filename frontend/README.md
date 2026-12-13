# InterviewPilot AI — Frontend (`frontend/`)

React 18 + TypeScript + Vite single-page application serving both the **Customer Portal** (`/login`, `/signup`, `/dashboard/**`) and the **Founder / Company Admin Portal** (`/portal-select`, `/admin/login`, `/admin/**`).

## Directory Layout

- `src/components/` — Reusable UI primitives (`ui/`), cross-cutting widgets (`common/`), and System Design viewers (`lld/`, `hld/`)
- `src/features/` — Feature-scoped modules (`auth/`, `dashboard/`, `dsa/`, `mock-interview/`, `payments/`, `resume-studio/`, `system-design/`, `assistant/`)
- `src/pages/` — Route-level screens for customer modules and the Admin Control Center (`admin/`)
- `src/layouts/` — `AppLayout`, `AdminLayout`, `AuthLayout`, `Sidebar`, `Topbar`, `GlobalSearchModal`
- `src/routes/` — `AppRouter` with `UserProtectedRoute` and `AdminProtectedRoute`
- `src/services/` — Typed HTTP/WebSocket clients (`apiClient.ts`, `enterpriseAdminService.ts`, `paymentService.ts`, etc.)
- `src/store/` — Zustand state stores (`authStore`, `appStore`, `paymentStore`, `interviewSessionStore`, `aiAssistantStore`, `toastStore`)
- `src/hooks/`, `src/types/`, `src/utils/`, `src/data/`, `src/design/` — Shared hooks, types, helpers, and curriculum catalogs
- `tests/` — Fast Node unit tests (`node --test`)
- `e2e/` — Playwright Chromium end-to-end specs

## Local Development

```bash
cd frontend
cp .env.example .env.local   # Optional: set VITE_GOOGLE_CLIENT_ID / VITE_RAZORPAY_KEY_ID
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Vite proxies `/api` and `/ws` to `http://127.0.0.1:8080` by default (`API_PROXY_TARGET` overrides it).

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start Vite development server |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm test` | Run frontend unit tests (`tests/*.test.mjs`) |
| `npm run build` | Typecheck + Vite production bundle into `frontend/dist/` |
| `npm run preview` | Preview production bundle locally |
| `npm run test:e2e` | Run Playwright Chromium E2E suite (`e2e/*.spec.ts`) |

## Security Rules

- Never place private API keys, OAuth client secrets, or Razorpay secrets in `VITE_*` variables — Vite bundles them into client JavaScript.
- Route guards (`UserProtectedRoute`, `AdminProtectedRoute`) are UX boundaries only; all data access and administrative privileges are enforced by the Spring Boot backend.
