# Pre-Submission Audit — Multi-Company Support Ticket System

> **Nature of this document:** read-only audit. No application source code, schema,
> data, environment, dependencies, or deployment settings were modified during this
> audit. The only file created is this report. Safe verification actually executed:
> both production builds, API unit tests, Prisma schema validation, ESLint (no-fix
> mode), and TypeScript checks. The database-backed e2e suite was **not** re-run
> (it truncates its test database, which the audit restrictions prohibit changing),
> so runtime behaviours below are distinguished as *code-inspected* vs *verified*.
> No credentials, tokens, or secrets are reproduced in this report; demo logins are
> documented in `README.md` / the seed script as intended for evaluators.

**Audit date:** 2026-12-27 · **Project root:** repository root containing `api/`, `web/`, `docker-compose.yml`

---

## 1. Executive summary

The application is **substantially complete and matches the required stack exactly**
(Next.js + TypeScript frontend, NestJS + TypeScript backend, PostgreSQL via Prisma 7
with one committed migration). The core domain — tenant isolation, ticket workflow,
SLA, attachments, internal notes, activity history, real-time updates, seed data,
and a 12-scenario real-DB e2e suite — is implemented in code with consistently
company-scoped queries, composite same-company foreign keys, DB-re-read identity on
every protected request, and transaction-locked mutations.

**The code is not the submission blocker. Deployment/publication is.** There is
**no git remote, nothing has been pushed, and no live demo URL exists** anywhere in
the repo. The assignment requires *both* a reviewer-accessible repo link and a live
demo reachable until the interview. As of this audit neither can be submitted.

Secondary findings: both production builds and the 3 unit tests pass today; the
repo-wide TypeScript check fails only on type errors inside the e2e spec (the
production build config passes); API ESLint reports 104 problems in `src/`
(89 auto-fixable formatting, 15 substantive); the e2e suite (recorded 13/13 on
2026-12-26 in `README.md`/`PROGRESS.md`) was not re-executed under audit
restrictions; responsive/mobile layout has never had an on-device visual pass.

**Counts (40 requirements audited): PASS 9 · PARTIAL 25 · FAIL 4 · NOT TESTED 2.**
Most PARTIALs are "implemented and code-inspected, runtime not re-verified in this
audit" rather than missing features — see §5–§6 for the distinction per row.

## 2. Actual project architecture

| Layer | Actual implementation (verified from manifests/files) |
|---|---|
| Repo layout | Monorepo at root: `web/` (Next.js), `api/` (NestJS), `docker-compose.yml` (Postgres 17 only), `ticket-assessment-kit/` (reference material, **gitignored/untracked**, contains private links) |
| Frontend | Next.js 15.5 / React 19 / TypeScript 5.7, Tailwind 3.4, `socket.io-client` 4.8.4. Routes: `/`→redirect `/login`, `/login`, `/tickets` (staff queue), `/tickets/[id]`, `/my-tickets` (customer portal), `/agents`. Components in `web/src/components/`; API client + token handling in `web/src/lib/api.ts`; socket singleton in `web/src/lib/socket.ts` |
| Backend | NestJS 11.2 / TypeScript (CommonJS), Express, `class-validator` DTOs with global whitelist pipe (`forbidNonWhitelisted`), `@nestjs/jwt` + `argon2`, Socket.IO gateway (`@nestjs/platform-socket.io`) on the same server |
| Database | PostgreSQL via Prisma 7.10 (`@prisma/client`, `@prisma/adapter-pg`, `pg`). Schema: `companies, users, tickets, messages, attachments, activity_logs`. **One** committed migration (`20261225170403_init`). Attachments stored as private `bytea` in Postgres (no public file path/URL) |
| Tenant isolation (DB) | Composite FKs: `tickets/messages/attachments/activity_logs` reference `users(company_id,id)` / `tickets(company_id,id)`, so cross-company references are impossible at DB level; unique indexes on `(company_id,id)` |
| AuthN/AuthZ | JWT `{sub}` only, 1h expiry, `JWT_SECRET` required (`getOrThrow`). `JwtAuthGuard` verifies signature then **re-reads the user row on every request** (role/company/active from DB). `RolesGuard` + `@Roles` per endpoint. Client-supplied `companyId`/`role` rejected by DTO whitelisting (400) |
| Realtime | Socket.IO namespace middleware verifies handshake-`auth` token (never URL query) and re-reads DB user; subscribe by `{ticketId}` only → server-derived rooms `company:<id>:ticket:<id>:public` (owner+staff) and `:staff` (staff only); per-delivery DB re-check; emits only `{ticketId}` invalidations after REST commit. Single instance, no Redis (in-memory rooms) |
| Mutations | Interactive transactions: fresh actor re-check, `SELECT … WHERE id AND company_id FOR UPDATE` (parameterised `$queryRaw`), validate, write change + `activity_logs` only on actual change, commit, then emit |
| Deployment config | `docker-compose.yml` provides **PostgreSQL 17 only** (api/web run on host/PaaS). Exact hosted sequence documented in `README.md` (direct PG URL → `migrate deploy` → seed → API → web with `NEXT_PUBLIC_API_URL` set pre-build). No Vercel/hosting config in repo; no live URL |
| Git | Branch `master`, **10 meaningful commits** (scaffold → db/auth/seed → tickets → realtime → web → tests → docs → Stitch redesign ×2), working tree clean, **no remote configured** |

## 3. Implemented features (code-inspected; runtime evidence noted in §5)

- Auth: login (identical 401 for unknown/wrong/inactive), `/auth/me`, `/companies/me`, agent CRUD (ADMIN writes; ADMIN+AGENT reads incl. workload endpoint).
- Tickets: create (CUSTOMER, multipart, exactly one file), scoped list/detail/messages/activity/attachment-download, status/priority/assignee PATCHes (ADMIN/AGENT), public replies (AGENT/CUSTOMER-owner), internal notes (AGENT only, per kit contract).
- Workflow: strict forward `OPEN → IN_PROGRESS → RESOLVED → CLOSED`; customer reply on `RESOLVED` reopens to `OPEN` in-txn with audit log; `CLOSED` rejects replies **and** notes with 409 storing nothing; invalid/skipped transitions 409; same-value edits are log-free no-ops.
- SLA: due = `created_at` + 2h/8h/24h (HIGH/MEDIUM/LOW, UTC calendar hours); first response = first **agent public** reply only (once, under lock); pre-response priority change recomputes from original `created_at`, post-response frozen; reopen never resets; state `MET | LATE | AWAITING_FIRST_RESPONSE` (exactly-at-deadline is on time).
- Attachments: ≤5 MiB enforced by Multer limit (413) + service check; PDF/PNG/JPG by **magic-byte signature** with extension must match (400 otherwise); exactly-one-file rule; private DB storage; metadata-only DTOs; authenticated scoped download with `nosniff`/`no-store`.
- Listing: server-side status/priority/`agentId` filters, `q` search over title+description only (internal notes are never searched), allowlisted sorts (`createdAt`, `updatedAt`, `firstResponseDueAt`, `priority` — each `:asc/:desc` subset per DTO) with `id` tie-break, `page`/`limit` (≤50) with scoped count; invalid params 400.
- Activity history: status/priority/assignee changes (old/new/actor/server time) written in the mutation transaction; customers receive field/old/new **without actor identity**, staff receive actor name/role.
- Frontend: real API client (JWT in `Authorization` header, blob attachment download — token never in URLs), socket refetch-on-invalidation, debounced server search + filters + pagination, SLA breached/met/due-soon rendering (queue, detail pill, customer chip), skeleton loading + explicit empty/error states, client-side file size/type checks, agents admin (create, activate/deactivate), role-based shells/nav.
- Seed: idempotent (`upsert` by unique email/company name), 2 companies × ADMIN/AGENT/CUSTOMER plus a second Company-A customer (owner-isolation demo), fictional data only.
- Tests: unit `sla.spec.ts` (2 tests) + template spec; e2e `api/test/harbor.e2e-spec.ts` — **12 scenarios** covering the kit's acceptance list (cross-company 404s, customer ownership, workflow/reopen, closed rejection, SLA edges, attachment matrix, assignment rules, search/pagination, socket isolation, revocation, close-vs-reply race, first-response race). E2e is hard-bound to a `*_test` database (`api/test/e2e-setup-env.ts` refuses anything else) and truncates before/after itself.

## 4. Missing and broken features

1. **No publication path (blocker):** no git remote, nothing pushed, no live demo URL. `README.md` "Deployment" correctly describes the hosted sequence as *pending user accounts*.
2. **Repo-wide typecheck fails** on the e2e spec (3 errors, §7) — production build unaffected (build config excludes tests), but an evaluator running `tsc --noEmit` sees failures.
3. **API lint fails:** 104 problems in `src/` (89 Prettier-fixable, 15 substantive: unsafe-`any` access in guards/decorator/gateway, unused vars, floating/misused promises in `main.ts`/gateway). Including tests: 376. Note the `lint` script itself runs `eslint --fix` (mutating) — do not run blindly pre-submission.
4. **Admin cannot post public replies or internal notes** (replies: AGENT/CUSTOMER; notes: AGENT only — matches kit contract §"POST /tickets/:id/notes (agent only)" and is documented in README/UI copy). Visibility for admins is full. Low risk against the kit, but a strict reading of "admin manages/handles" may probe it — flagged, not treated as a defect to rush-fix.
5. **Minor business-logic gap:** priority/assignee can still be changed on a `CLOSED` ticket (only status transitions and replies/notes are closed-guarded). Logged, so auditable, but worth a guard if time permits.
6. **Assessor-facing polish gaps:** bucketed `priority:asc` sort only (no `priority:desc`); no upload progress bar (spinner/submitting state only — kit acceptance #12 mentions progress); no login rate-limiting; no security-headers middleware; JWT stored in `localStorage` (XSS-exposure trade-off, standard for this scope).
7. **Bonus email queue:** not implemented (template only) — explicitly optional, correctly deferred.
8. **Known warning:** `pg` deprecation warning during `$queryRaw` in interactive transactions (documented in README/PROGRESS; race tests recorded passing against it).
9. **Repo hygiene:** `web/stitch/` design-reference HTML (10 files, 448K) is tracked in git — harmless but bloat; `ticket-assessment-kit/` correctly untracked/ignored. No `.env` tracked (verified); worktree statues clean apart from ignored artifacts.

## 5. Requirement compliance matrix

Status key: **PASS** implemented + verified this audit · **PARTIAL** implemented, code-inspected (and/or prior recorded run) but not fully re-verified / incomplete · **FAIL** missing or broken · **NOT TESTED** cannot verify safely here.

| Requirement | Status | Evidence | Remaining work |
|---|---|---|---|
| Next.js + TypeScript frontend | PASS | `web/package.json` (Next 15.5, TS 5.7); production build §7 | — |
| NestJS + TypeScript backend | PASS | `api/package.json` (Nest 11.2); `nest build` §7 | — |
| PostgreSQL with migrations | PASS | `schema.prisma` valid (local Prisma check §7); 1 committed migration with composite tenant FKs | `migrate deploy` on hosted DB at deploy time |
| Docker (optional) | PARTIAL | `docker-compose.yml` = Postgres 17 only; api/web not containerised | Optional; document-only is acceptable |
| Company Admin: manage agents, view own-company tickets | PARTIAL | `agents.controller/service` (ADMIN-only writes, company-scoped, 409 dup, 404 foreign); staff queue/detail scoped by `scopeWhere` | Runtime re-verification (e2e #2/#7 recorded, not re-run) |
| Agent: handle own-company tickets | PARTIAL | Replies/notes/status/priority/assignee endpoints role-guarded; scoped reads | Runtime re-verification |
| Customer: create, view only own tickets | PARTIAL | `scopeWhere` adds `customerId=user.id`; `findScopedTicket`/locked-tx owner check → 404 | Runtime re-verification (e2e #2 recorded) |
| Ticket creation: title/description/priority + one attachment | PARTIAL | `CreateTicketDto` (trimmed, capped lengths); controller requires file; service requires non-empty buffer | Runtime re-verification (e2e #6 recorded) |
| Attachment rules: ≤5 MB, PDF/PNG/JPG | PARTIAL | Multer 5 MiB `files:1` (413/400 mapped), magic-byte detect + extension match, metadata-only DTO, private download | Runtime re-verification (matrix in e2e #6 recorded) |
| Server-side filtering (status/priority/agent) | PARTIAL | `ListTicketsDto` enums/`agentId`; `list()` builds scoped `where`; invalid → 400 | Runtime re-verification (e2e #8 recorded) |
| Server-side search | PARTIAL | `q` → insensitive contains on title/description only; notes never searched | Runtime re-verification |
| Server-side sorting (allowlisted) | PARTIAL | `SORT_OPTIONS` allowlist + `id` tie-break; bogus sort 400 (e2e #8 recorded) | Runtime re-verification |
| Server-side pagination + scoped total | PARTIAL | `page`/`limit≤50` validated; same `where` for rows and `count` | Runtime re-verification |
| Real-time customer↔agent conversation | PARTIAL | Gateway: handshake auth, server-derived rooms, `{ticketId}`-only events post-commit; frontend refetch-on-event + resubscribe | Two-browser manual pass not done this audit (scripted 2-client run recorded in PROGRESS/README) |
| Internal notes visible only to admins+agents | PARTIAL | Notes AGENT-created (kit contract); staff reads include `kind`, customer query filters `kind=PUBLIC` at DB level and DTO omits `kind` | Runtime re-verification; admin *creation* intentionally absent (§4.4) |
| Notes never in customer REST responses | PARTIAL | `listMessages` DB-level redaction; ticket DTO has no note fields/counts; notes don't touch ticket row/`updatedAt` | Runtime re-verification (e2e #9 recorded) |
| Notes never in WebSocket events to customers | PARTIAL | Notes emit only to `:staff` room; customers never join it; per-delivery staff+scope re-check; payload is `{ticketId}` only | Runtime re-verification (e2e #9 recorded) |
| Assignment/reassignment to same-company agents | PARTIAL | Locked update verifies active same-company `AGENT` (400 otherwise), unassign via `null`, audit-logged | Runtime re-verification (e2e #7 recorded) |
| Activity history (status/priority/agent) | PARTIAL | `logChange` in-txn, only on actual change; staff DTO includes actor, customer DTO omits identity | Runtime re-verification (e2e #3/#7 recorded) |
| Strict company isolation; cross-company ⇒ 404 | PARTIAL | Every query scoped by DB-derived `companyId`; locked mutation `WHERE id AND company_id FOR UPDATE`; composite FK backstop; list/count same scope | Runtime re-verification (e2e #1 recorded) |
| Customer cannot access other customers' tickets | PARTIAL | Owner predicate in scope + in locked tx; non-owner ⇒ 404 on reads/writes/download | Runtime re-verification (e2e #2/#6 recorded) |
| Statuses open/in_progress/resolved/closed + flow | PARTIAL | Prisma enum; `STAFF_TRANSITIONS` forward-only, skips/backwards 409 | Runtime re-verification (e2e #3 recorded) |
| Customer reply reopens RESOLVED | PARTIAL | `addReply`: CUSTOMER+RESOLVED ⇒ `OPEN` + log in same tx | Runtime re-verification (e2e #3 recorded) |
| Closed tickets accept no replies | PARTIAL | Replies **and** notes 409 on CLOSED, nothing stored (e2e #4 recorded assertion) | Runtime re-verification |
| First-response SLA 2h/8h/24h | PASS | `sla.ts` `SLA_HOURS`; **unit tests executed this audit: deadlines + due-edge pass** (§7) | — |
| Late tickets clearly marked | PARTIAL | Backend `slaState=LATE`; UI: queue "Breached −…"/count, detail pill, customer chip (`ui.tsx`, `CustomerPortal.tsx`) | Visual/manual confirmation on live demo |
| Authentication + API-level role authorization | PARTIAL | JWT `{sub}` 1h; guard re-reads DB user per request; `RolesGuard` per endpoint; disabled account ⇒ 401 even with valid token | Runtime re-verification (e2e #10 recorded) |
| Backend validation + clear errors | PARTIAL | DTO caps/enums, global whitelist pipe, structured 400/401/403/404/409/413 mapping | Runtime re-verification |
| Loading and empty states | PARTIAL | Skeleton rows + explicit empty/filtered states in queue, detail, portal (code-inspected) | Browser confirmation |
| Responsive mobile UI | NOT TESTED | Responsive construction present (in-card table scroll, stacking grids, ≥44px targets); README itself states no device pass | Manual 375/768/1440 check on live demo (**P1**) |
| ≥5 automated business-rule tests | PASS | 12 e2e scenarios + 2 SLA unit tests + templates; counts verified by inspection | Keep suite green (§6/P0-2) |
| E2E suite passes on current HEAD | NOT TESTED | Recorded 13/13 on 2026-12-26 (README/PROGRESS); **not re-run** — truncates test DB, prohibited this audit | Run `npm run test:e2e` once pre-submission (**P0-2**) |
| Fake seed data + test logins (all 3 roles) | PARTIAL | `prisma/seed.ts`: 2 companies, all roles + 2nd A-customer, idempotent upserts; logins documented in README (values not reproduced here) | Re-seed on hosted DB at deploy |
| Env-var requirements documented | PASS | `api/.env.example` (`DATABASE_URL,JWT_SECRET,PORT,APP_ORIGIN`), `web/.env.example` (`NEXT_PUBLIC_API_URL`) | Hosted values at deploy |
| README (setup/credentials/decisions/gaps) | PASS | Root README covers setup, permission matrix, SLA/attachment assumptions, realtime, deployment order, known gaps | Add live + repo URLs once published |
| Git history meaningful | PASS | 10 commits, logical progression, clean tree | — |
| Repo pushed / reviewer-accessible | FAIL | `git remote -v` empty; nothing pushed | **P0-1** |
| Live demo reachable until interview | FAIL | No URL anywhere; hosted deploy pending user accounts (README §Deployment) | **P0-1** |
| Production builds | PASS | api `nest build` ✅, web `next build` ✅ (8 routes) — executed this audit (§7) | — |
| TypeScript typecheck (repo-wide) | FAIL | `tsc --noEmit` (full config incl. tests): 3 errors in `test/harbor.e2e-spec.ts:150,157` (`INestApplication<App>` misuse); build-config & web checks pass | Fix e2e spec typing (**P1**) |
| Lint clean | FAIL | API `src/`: 104 problems (89 Prettier-fixable; 15 unsafe-any/unused/floating-promise); `src+test`: 376 | eslint --fix `src` + targeted fixes (**P1**) |
| Bonus email queue (optional) | FAIL | Not implemented (template only), correctly deferred per kit | P2 only after core submitted |

**Totals: PASS 9 · PARTIAL 25 · FAIL 4 · NOT TESTED 2 (40 rows).**

## 6. Security audit findings

Direct answers to the eight mandated probes (evidence = code path inspected this
audit; recorded e2e assertions noted where they exist):

1. **Company A → Company B ticket by URL ID? Blocked.** Reads: `findScopedTicket` requires `{id, companyId: <DB-derived>}` → `NotFoundException` (404, indistinguishable from missing). Mutations: locked query `WHERE id = ? AND company_id = ? FOR UPDATE` → 404 before any write. Attachment/activity/messages likewise pre-scoped. Composite `(company_id,id)` FKs make even a buggy write impossible to persist cross-tenant. *(Recorded e2e #1 asserts 404 on detail/messages/activity/attachment for B-ticket under A-admin/agent.)*
2. **All queries scoped by `companyId`? Yes, with one deliberate exception.** Every ticket/message/attachment/activity/agent query carries the guard-resolved `companyId` (grep-verified across `api/src`). The only unscoped lookups are (a) login by globally-unique email (tenant not yet known; documented), and (b) user-row re-reads by primary key comparing `companyId/role/active` against the token identity. No endpoint accepts client-supplied `companyId` (whitelist pipe → 400).
3. **Customer → other customer's ticket? Blocked (404).** `scopeWhere` appends `customerId = user.id` for CUSTOMER; locked mutations re-check `ticket.customer_id === user.id` → 404. *(Recorded e2e #2/#6.)*
4. **Internal notes via REST to customers? Blocked at three layers.** Query-level `kind=PUBLIC` filter; DTO omits `kind` and author role for customers; notes never update the ticket row (no `updatedAt`/preview/count signal), and list search only scans title/description. *(Recorded e2e #9 asserts body absence + no `kind` key.)*
5. **Internal notes via WebSocket? Blocked.** Customers join only the `:public` room (server-derived, after scope check); staff room additionally requires ADMIN/AGENT at subscribe **and** is re-verified per-socket at delivery (`fetchSockets` + fresh DB user + scope). Payloads are `{ticketId}` only — no bodies, counts, or previews ever traverse the socket. *(Recorded e2e #9: customer received zero events on note creation.)*
6. **Assign to another company's agent? Blocked (400).** Assignee lookup requires same `companyId` + `role=AGENT` + `active`, inside the locked transaction; cross-company/inactive/non-agent all rejected; composite FK is the backstop. *(Recorded e2e #7.)*
7. **Replies on closed tickets? Blocked (409).** Both replies and notes check `CLOSED` inside the row lock before insert; nothing stored, no event. *(Recorded e2e #4 + race e2e #11 asserts exactly-one-consistent-outcome vs concurrent close.)*
8. **Resolved reopens on customer reply? Yes.** Same transaction sets `OPEN` and writes the status activity entry; agent replies do not reopen (correct per spec). *(Recorded e2e #3, incl. audit old/new assertion.)*

Additional observations (not blockers): forged `role`/`companyId` fields → 400
(whitelist); disabled users lose REST access immediately (DB re-read) and socket
access at next delivery (disconnect, no event — recorded e2e #10); bad-signature
socket tokens rejected at handshake via namespace middleware (recorded e2e #9);
passwords argon2-hashed, safe DTOs strip `passwordHash`; generic login errors
(no account enumeration); attachment download sets `nosniff`/`no-store` and the
JWT never appears in a URL. Residual hardening opportunities: no login
rate-limiting, no `helmet` headers, JWT in `localStorage`, socket origin check
permits missing `Origin` header (token still mandatory), `npm audit` reports
4 high-severity findings in the API's *dev/Prisma* dependency chain (`effect`/
`mysql2` via `prisma` — MySQL is unused at runtime; fixing requires a breaking
Prisma upgrade and is **not** recommended inside the remaining hour) and 2 in `web/`.

**No critical application-security defects were found.** The tenant-isolation
design (DB-derived scope + composite FKs + locked mutations + redacted DTOs +
need-to-know socket rooms) is coherent and consistently applied.

## 7. Test and build results (this audit, 2026-12-27)

| Check | Command | Result |
|---|---|---|
| API production build | `cd api && npm run build` | ✅ PASS (exit 0) |
| Web production build (+built-in type/lint phase) | `cd web && npm run build` | ✅ PASS — 8 routes (incl. dynamic `/tickets/[id]`) |
| API unit tests | `cd api && npm test` | ✅ PASS — 3/3 (2 SLA specs + template) |
| Prisma schema validation | `api: ./node_modules/.bin/prisma validate` | ✅ "schema is valid" (Prisma 7 local CLI; root `npx prisma` resolves Prisma 8 — ignore) |
| Migration integrity | inspection | ✅ 1 migration committed (`20261225170403_init`), schema↔migration consistent incl. composite FKs/uniques |
| API TypeScript (build config) | `tsc --noEmit -p tsconfig.build.json` | ✅ PASS |
| API TypeScript (full cfg incl. tests) | `tsc --noEmit -p tsconfig.json` | ❌ FAIL — 3 errors: `test/harbor.e2e-spec.ts(150,5) TS2322`, `(150,43) TS2344`, `(157,41) TS2339` (`INestApplication<App>` misused; `App` is a supertest type). Jest/ts-jest tolerates it at runtime (recorded), `nest build` excludes tests — hence builds pass |
| API ESLint (`src/`, no-fix invocation) | `eslint "src/**/*.ts"` | ❌ FAIL — 104 problems (103 errors, 1 warning): 89 `prettier/prettier`, 6 unsafe-member-access, 4 unsafe-assignment, 1 unsafe-return, 2 unused-vars, 1 no-floating-promises (`main.ts:22`), 1 no-misused-promises (gateway middleware). `src+test`: 376 problems. ⚠️ `npm run lint` itself applies `--fix` |
| Web standalone lint | — | ⚠️ No ESLint config/scripts beyond `next lint` (deprecated in Next 15); Next build's lint/type phase passed |
| API e2e suite | `npm run test:e2e` | ⏸ **NOT RUN** (truncates `support_test`; prohibited by audit restrictions). Prior recorded result 2026-12-26: **13/13 ✅** (README/PROGRESS). Suite code inspected: real DB/socket/multipart, hard test-DB guard |
| Dependency audit | `npm audit` (api/web) | ⚠️ api: 23 vulns (4 high, dev/Prisma chain); web: 2 (1 high, 1 moderate). No installs/upgrades attempted |

## 8. Deployment readiness

**Ready except the publication steps themselves.** Local production-like sequence
was executed and recorded on 2026-12-26 (`migrate deploy` → seed → API `start:prod`
→ web build/start, 18/18 HTTP + 6/6 socket smoke checks per PROGRESS). The hosted
sequence is documented verbatim in `README.md` §Deployment and is correct in order
(direct DB URL → migrate → seed → API env → web env pre-build). Remaining blockers
are purely operational: no hosting accounts used yet, no `git remote`, no URLs to
publish/submit. Hosting constraints to respect: API host must support long-lived
processes + WebSockets (single instance; in-memory Socket.IO rooms — no Redis
adapter) and `APP_ORIGIN` must be the exact web origin; `NEXT_PUBLIC_API_URL` is
baked at web build time. Docker covers Postgres only (by design, optional).

## 9. Prioritized remaining tasks (~1 hour left)

### P0 — Critical (submission blockers)
1. **Publish:** push repo to a reviewer-accessible remote; deploy hosted Postgres → `migrate deploy` → seed → API → web; put **both URLs** in README and submit via invitation channel; keep demo up.
2. **Re-run e2e once on current HEAD** (`cd api && npm run test:e2e`, isolated `support_test` only) and confirm 13/13 — last recorded run predates the Stitch-clone commits (which touched sort allowlist + workload endpoint). This converts most PARTIALs to verified.
3. **Live incognito smoke** on deployed URLs: 3-role logins, A→B ticket URL ⇒ "not found", second-browser public reply without refresh, internal note invisible to customer, attachment upload/download, closed-ticket reply rejection.

### P1 — Important (finish if P0 leaves time)
4. Fix the 3 full-config TS errors in `test/harbor.e2e-spec.ts` (~150/157) so `tsc --noEmit` is repo-clean; then `eslint --fix` scoped to `api/src` (89 formatting fixes) and hand-fix the 15 substantive findings if trivial.
5. Manual responsive pass at 375/768/1440 on the live demo (the only NOT TESTED core requirement); fix any overflow found.
6. Guard priority/assignee changes on `CLOSED` tickets (409) for strict workflow hygiene.

### P2 — Optional (do not displace P0/P1)
7. Bonus email queue (DB outbox + worker post-commit); full-app Dockerfiles; Redis Socket.IO adapter; login rate-limiting/helmet; upload progress bar; untrack `web/stitch/` references; dependency-audit upgrades (breaking Prisma 8 — *not* now).

## 10. Recommended implementation order for the remaining time

1. **(10 min)** Run e2e on current HEAD; fix only if red.
2. **(25 min)** Hosted deploy per README order + `git push`; record both URLs in README; commit.
3. **(10 min)** Incognito live smoke (3 roles, cross-tenant 404, realtime, notes, attachment, closed) + 375px viewport glance.
4. **(10 min)** TS spec-type fix + `eslint --fix api/src`; rebuild both apps to confirm still green.
5. **(5 min)** Final README link check; submit repo + demo links; stop. Everything in P2 is explicitly deferrable.

---
*Audit scope note: runtime behaviours marked PARTIAL rest on (a) line-level code
inspection this audit and (b) the recorded 2026-12-26 scripted/e2e evidence in
`README.md`/`PROGRESS.md`. They were not re-executed because the audit forbade
database changes. Step 1 of §10 closes that gap.*

---

## Addendum — Final verification (2026-12-27, implementation stage 1)

**Scope:** run the complete e2e suite on current HEAD (`ac6f05c` + this stage's
test-guard hardening, uncommitted); fix only genuine test-safety issues; no UI,
schema, deployment, dependency, or environment changes; nothing pushed.

### Database safety verification

- Inspected `api/test/e2e-setup-env.ts`, `api/test/e2e-global-setup.ts`,
  `api/test/jest-e2e.json`, `api/prisma7.config.ts`, `api/src/prisma/prisma.service.ts`,
  the `test:e2e` script, and `api/.env` (database **name only** — no credentials
  printed anywhere in this stage).
- **Finding:** both guards used `url.includes('support_test')` — a substring
  check over the whole connection string. A URL such as
  `postgresql://support_test@host/support_dev` would have passed and the suite
  would have truncated the **development** database. This did not meet the
  "database name ends in `_test`" requirement and was hardened (below).
- **Fix (test harness only, no production code/config touched):** both guards now
  parse the URL with `new URL(...)`, take the database name from the path, and
  require `/_test$/` on that name (fail-closed on unparseable URLs, error message
  contains no connection string). Default remains `support_test`.
- **Negative probe:** `DATABASE_URL` pointed at a `support_dev`-named database →
  global setup refuses immediately ("database name does not end in `_test`")
  before any connection/migration. Dev DB users count unchanged (7).
- **Isolation, empirically:** dev (`support_dev`) before = 7 users / 0 tickets;
  after the full suite = **7 users / 0 tickets (unchanged)**. Test DB after suite
  = 0 users / 0 tickets (suite's own documented truncate cleanup on the verified
  test database only). Prisma's own log line during the run confirms the
  datasource database name is `support_test`. Separate databases for dev/test
  exist locally (`support_dev`, `support_test`, `support_shadow`); no production
  database is configured in this repo/environment.

### E2E results

`cd api && npm run test:e2e` → **Test Suites: 2 passed · Tests: 13 passed**
(12 Harbor acceptance scenarios + 1 template), 3.8s, exit clean. This covers, on
current HEAD: cross-company 404s, customer ownership/escalation rejection,
workflow transitions + reopen + audit, closed-ticket rejection, SLA
2h/8h/24h + due-edge + note≠first-response + freeze/recompute, attachment
accept/reject/download matrix, assignment rules, search/filter/sort/pagination,
socket handshake/scope/public-vs-staff isolation, revocation, close-vs-reply
race, concurrent first-response race. The §5 PARTIAL rows resting on these
scenarios are now **runtime-verified** (this supersedes the audit scope note
above for e2e-covered behaviours; browser/device items remain as noted).
Known benign warnings during the run: Node `ExperimentalWarning` (VM modules,
expected for Prisma 7 + Jest) and the documented `pg` client.query deprecation
warning inside interactive transactions (behaviour verified correct by the race
scenarios).

### Code changes made in this stage

| File | Change |
|---|---|
| `api/test/e2e-setup-env.ts` | Strict DB-name guard (parse URL path, require `_test` suffix) replacing substring check |
| `api/test/e2e-global-setup.ts` | Same strict guard before `prisma migrate deploy` |
| `docs/COMPANY_ASSIGNMENT_AUDIT.md` | This addendum |

No application source, schema, assertions, dependencies, or env files changed.
No tests were removed or weakened; no new dependencies introduced.

### Final build and unit test results (2026-12-27, after the guard fix)

| Check | Result |
|---|---|
| API production build (`nest build`) | ✅ PASS |
| Web production build (`next build`, 8 routes) | ✅ PASS |
| API unit tests (`npm test`) | ✅ 3/3 passed (2 suites) |
| API e2e (`npm run test:e2e`) | ✅ 13/13 passed (2 suites) |

### Remaining deployment blockers (unchanged)

1. **P0:** No git remote/push and no live demo — hosted Postgres deploy
   (`migrate deploy` → seed → API → web), publish both URLs, keep demo online.
2. **P1:** Repo-wide `tsc --noEmit` still fails on 3 type errors in
   `api/test/harbor.e2e-spec.ts` (~lines 150/157, `INestApplication<App>` misuse;
   does not affect Jest execution or production builds); API ESLint still
   reports 104 `src/` problems (89 Prettier-fixable).
3. **P1:** Manual responsive pass (375/768/1440) and two-browser realtime check
   on the **live** demo still outstanding.
4. **P2:** `pg` deprecation-warning hardening; bonus email queue (optional).
