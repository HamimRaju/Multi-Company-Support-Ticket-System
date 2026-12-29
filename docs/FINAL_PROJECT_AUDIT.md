# Final Project Audit — Multi-Company Support Ticket System

Audit date: 2026-12-29 · Branch: `main` @ `ba7c5e5 Project complete` · Worktree at audit start: **clean** (no uncommitted or untracked non-ignored changes). 100 tracked files.

## Repository shape

| Area | Contents |
|---|---|
| `api/` | NestJS 11 + Prisma 7, `src/{auth,agents,companies,tickets,realtime,health,prisma}`, Jest unit + isolated-DB e2e (`test/harbor.e2e-spec.ts`, 12 scenarios), Prisma schema + 1 migration, `seed.ts` (users) + `seed-demo-data.ts` (fictional tickets) |
| `web/` | Next.js 15 + React 19, routes `(auth)/login`, `(app)/{tickets,tickets/[id],my-tickets,agents}`; components `AppShell, LoginForm, TicketQueue, TicketDetail, CustomerPortal, AgentsAdmin, ui`; `lib/{api,socket,types,utils}`; `stitch/` design-reference HTML |
| Root | `README.md`, `PROGRESS.md`, `docker-compose.yml` (local Postgres 17 only), `docs/COMPANY_ASSIGNMENT_AUDIT.md`, `.gitignore` |

Ignored correctly: `api/.env`, `web/.env`, `prod-ca-2021.crt`, `api/src/generated/`, `dist/`, `.next/`, `node_modules/`. No secrets tracked (grep verified; only the documented fictional demo password for `@*.harbor.test` accounts).

## Categories

### Safe to remove
- `web/stitch/*.html` (10 files, ~436 KB) — Stitch design exports. Not imported by any code, not part of the Next build; the implemented UI lives in `web/src`. Design provenance is already recorded in `PROGRESS.md` / git history.
- Unused frontend exports (zero references outside their defining file, verified by grep): `SlaBadge`, `SkeletonRows`, `EmptyState`, `Field`, `cardCls`, `toolbarInputCls`, `primaryBtnCls`, `secondaryBtnCls` in `web/src/components/ui.tsx`; `formatCountdown`, `slaLabel` in `web/src/lib/utils.ts`. `roleHome` in `AppShell.tsx` is used internally only — de-export, keep the function. `setToken` in `web/src/lib/api.ts` is used internally only — de-export.

### Safe to simplify
- `api/README.md` is the unmodified NestJS starter README (badges, "Hello World" instructions) — replace with a short pointer to the root README.
- `api/prisma7.config.ts`: shadow DB URL hardcodes username `hamimraju` — derive from the OS user (same pattern as `api/test/e2e-setup-env.ts`) with `SHADOW_DATABASE_URL` override retained.

### Needs investigation (left untouched)
- Scaffold leftovers `AppController`/`AppService` (`GET /` → "Hello World!") + its unit/e2e template specs. Harmless, but the e2e template spec depends on it; removing means rewriting test suites at submission time. Preserved.
- DevDependencies with no direct source import: `@nestjs/schematics`, `ts-loader`, `source-map-support`, `@eslint/eslintrc`, `globals` (used in eslint config). Several (`reflect-metadata`, `rxjs`) are NestJS runtime peers despite no direct import. Removing any requires lockfile churn and build re-verification for zero runtime benefit. Preserved; listed for a future dependency pass.
- `CustomerPortal.tsx` re-implements ticket-detail logic that also exists in `TicketDetail.tsx` (role-specific views). A unification refactor is possible but risky this close to submission; both are API-scoped server-side regardless of which component renders.
- API `tsconfig.json` is not full `strict` (`noImplicitAny:false`, `strictNullChecks:true` only, inherited Nest defaults). No `any`/ts-ignore in source (grep clean). Tightening is a worthwhile follow-up, not a submission-eve change.

### Must preserve
- Prisma schema + migration `20261225170403_init` (composite same-company FKs), both seed scripts (`db:seed:demo` included), all routes, auth/guard/DTO logic, Socket.IO gateway, e2e safety guard (`*_test` DB name enforced), `docker-compose.yml`, generated-client gitignore rule, CA-cert local file handling.

### Potential bugs
- **Missing `.env.example` files (fixed in Phase 2):** root README instructs `cp api/.env.example …` and `cp web/.env.example …`, but neither file existed in the repo. Local setup following the README verbatim would fail at step 1.
- `web` lint script is `next lint` — deprecated in Next 15 and removed in Next 16; works today, will need `eslint` migration on upgrade.
- `api` lint glob includes non-existent `apps/`/`libs/` dirs (harmless with quoted globs expanding to src/test).
- Login timing: unknown/inactive emails skip the Argon2 verify, so response timing can distinguish them (generic error message is returned). Low impact for a demo; noted.

### Security concerns (reviewed, mostly strong)
- **Strong:** JWT verified then identity (`companyId`, `role`, `active`) re-read from DB on every REST request *and* inside every ticket transaction; gateway re-reads DB on connect/subscribe/each delivery; cross-company/foreign-owner access returns `404` (no existence leak); DTO whitelist+forbidNonWhitelisted blocks `companyId`/`role` smuggling; internal notes redacted at query level for customers and emitted only to staff rooms with per-socket re-checks; attachments magic-byte verified, extension must match content, ≤5 MiB enforced at multer limit *and* service, stored as private `bytea`, served `no-store`+`nosniff` without JWT-in-URL; remote DB TLS fails closed without the Supabase CA (`rejectUnauthorized:true`); e2e hard-refuses non-`*_test` databases.
- **Accepted demo trade-offs (document, don't change at submission):** JWT (1 h) + user profile in `localStorage` (XSS-exposed, standard for this scope); no login rate-limiting and no `helmet` headers (`x-powered-by: Express` visible live); public fictional demo password; gateway origin check is skipped when no `Origin` header is sent (non-browser clients still need a valid token + DB-scoped room join); single-instance in-memory Socket.IO (no Redis adapter).
- CORS is a single exact `APP_ORIGIN` on REST and gateway — correct for the deployment, but a second frontend origin would need a code change.

### Deployment concerns
- Live verified read-only during audit: `GET https://multi-company-support-ticket-system.onrender.com/health` → 200 `{"status":"ok"}` with CORS origin = Vercel frontend; frontend `/` → 307 (to `/login`), `/login` serves the app.
- Render build runs `prisma generate` without the runtime-only CA secret file — handled deliberately in `prisma7.config.ts` (non-connecting commands skip the cert-existence check, connecting commands fail closed).
- `NEXT_PUBLIC_API_URL` is baked at Vercel build time; changing the backend URL requires a frontend rebuild (already noted in README).
- No Dockerfiles / CI in repo; deployment is platform-native (Vercel + Render) as documented.

### Recommended improvements (post-submission)
- Login rate-limiting + `helmet`; move JWT to httpOnly cookies if the brief ever allows.
- Full `strict` TypeScript on the API and an `eslint`-based web lint.
- Remove scaffold `AppController` and template specs; prune unused devDependencies with a fresh lockfile + full test pass.
- Redis Socket.IO adapter for multi-instance scaling; queued email outbox (already listed in README known gaps).

## Business-rule verification map (Phase 6 detail)
Cross-company 404, customer ownership, internal-note redaction, reopen-on-reply, closed-reply 409, same-company assignment, SLA edges, socket isolation, demo-prefill-not-autologin: all covered by the existing isolated-DB e2e suite (12 scenarios) plus code inspection of `tickets.service.ts`/`tickets.gateway.ts`/`LoginForm.tsx` (`pick()` only sets form state). E2E was **not** re-run against any production database in this audit; see `docs/FINAL_SUBMISSION_REPORT.md` for what was actually executed.
