# Progress — Harbor Support (root tracking file; kit template in ticket-assessment-kit/PROGRESS.md preserved)

## Prompt 0 — Audit (done, read-only)
- Chosen design: Harbor Support, plum `#714086`, soft neutral canvas `#FCF9FD`.
- Architecture: Next.js web + NestJS api + PostgreSQL (Prisma 7) + Socket.IO (later), single instance, no Redis.
- Observed then: root-only Next mock, no git repo, no api/, no PostgreSQL/Docker available, coral theme (not plum).

## Prompt 1 — Scaffold & PostgreSQL Setup (done, awaiting review)
| Item | Actual result |
|---|---|
| Structure | Existing Next app moved `root → web/` (src, stitch refs, configs, lockfile preserved); `ticket-assessment-kit/` untouched at root. New `api/` scaffolded. |
| Git | `git init` at root (was not a repo). Nothing committed/pushed yet. |
| Nest | `@nestjs/cli@11` template: Nest `11.2.15`, TypeScript `5.9.3`, CommonJS (no `"type":"module"`). Latest CLI v12/ESM was tried first and discarded for kit/Prisma compatibility. |
| API deps (installed in api/) | `class-validator@0.15.1`, `class-transformer@0.5.1`, `pg@8.23.1`, `dotenv@18.0.10`, `@nestjs/config@4.0.4` (pinned to v4 for Nest 11; v12 also installed then downgraded), `@prisma/client@7.10.1`, `@prisma/adapter-pg@7.10.1`, dev: `prisma@7.10.1`, `@types/pg`, `tsx`. Scripts for prisma/@prisma/engines/esbuild approved via `npm approve-scripts`. |
| Prisma 7 | `prisma/schema.prisma` (placeholder, no models yet — Prompt 2), `prisma7.config.ts` (generated; loads dotenv, `DATABASE_URL`), generator `output=../src/generated/prisma`, `moduleFormat="cjs"`. `npx prisma validate` ✅, `npx prisma generate` ✅ (7.10.1). |
| Config | `ConfigModule.forRoot({isGlobal:true})`; `main.ts`: global `ValidationPipe({whitelist,forbidNonWhitelisted,transform})`, CORS exact `APP_ORIGIN`, `PORT` default 4000. `api/.env.example` committed with placeholders; `api/.env` local-only (gitignored, random JWT_SECRET, never printed/committed). |
| Health | `GET /health` → `{"status":"ok","timestamp":...}` verified live (`npm run build` + `start:prod` + curl). Initial `start:prod` failure (`dist/main` missing, caused by `prisma7.config.ts` entering the build) fixed by excluding it in `tsconfig.build.json`; rebuild verified `dist/main.js`. |
| PostgreSQL | No Docker/`psql` on machine → Homebrew `postgresql@17` (17.12) installed + `brew services start`. `pg_isready` ✅ accepting. Separate DBs created: `support_dev`, `support_test` (test query ✅). Dev `DATABASE_URL=postgresql://localhost:5432/support_dev` (Homebrew trust auth, OS user — local only). Docker alternative documented in `api/.env.example`. |
| Web baseline | `web/` existing mock preserved (still localStorage data until Prompt 2–4). Plum tokens added (`plum #714086`, hover/container); legacy `coral` alias remapped to plum so existing screens retheme; canvas `#FCF9FD`. `web/.env.example: NEXT_PUBLIC_API_URL=http://localhost:4000`; `web/src/lib/api.ts` exports `API_BASE_URL`. No KPI/revenue widgets added. |
| Verification (actual) | api: `npm run build` ✅, `npm test` ✅ 1/1 (template spec), `curl /health` ✅. web: `npm run build` ✅ (8 routes). Prisma validate/generate ✅. |

## Requirement status snapshot
- Scaffold/health/DBs/env: done (above). Schema/auth/seed/tickets/realtime/uploads/tests/UI wiring/deploy: **not started** (Prompts 2–6).

## Known gaps / risks
- npm audit reports vulnerabilities in scaffold deps (not yet audited/fixed — Prompt 5/6).
- Prisma `seed` not configured until Prompt 2 writes `prisma/seed.ts`.
- `web` mock (types use `ADMIN`, hardcoded mock login) remains until Prompt 2–4 replaces it.
- `ticket-assessment-kit/` gitignored (reference only; contains private links — do not publish).
- Last reviewed commit: none (git initialized, uncommitted).
- Live demo/repo links: none yet.

## Prompt 2 — Schema, Auth, Tenant Isolation & Seed (done, awaiting review)
| Item | Actual result |
|---|---|
| Schema | `api/prisma/schema.prisma`: companies / users / tickets / messages / attachments / activity_logs, snake_case maps, enums Role(ADMIN/AGENT/CUSTOMER)/Priority/TicketStatus/MessageKind. `users.@@unique([companyId,id])`, composite same-company FKs on tickets(customer+assignee)/messages/attachments/activity_logs, indexes company+status/priority/assignee/customer/created. One deviation: added `users.name` (display names) and `companies.name @unique` (idempotent seed) — minimal field list had neither. |
| Migration | `prisma migrate dev --name init` → `20261225170403_init` applied to `support_dev` (6 tables + `_prisma_migrations`, 12 FKs verified). Two real fixes en route: attachment needs `@@unique([companyId,ticketId])` for 1-1; local `DATABASE_URL` needs explicit user + explicit `support_shadow` shadow DB (P1010 otherwise). Same migration `migrate deploy` ✅ on `support_test`. |
| Deps added | `@nestjs/jwt`, `argon2@0.45.3` (scripts approved; verified hashing works). |
| Auth | `POST /auth/login` (argon2.verify; unknown/wrong/inactive → identical 401), JWT `{sub}` only, 1h. `JwtAuthGuard` verifies signature then **re-reads user from DB every request** (active/company/role from DB row; disabled → 401 even with valid token). `RolesGuard` + `@Roles`. DTO pipe forbids `companyId`/`role` smuggling (400). |
| Endpoints | `GET /auth/me`, `GET /companies/me` (DB-derived company), `GET/POST /agents`, `PATCH /agents/:id` — all ADMIN-only, own-company scoped, safe DTO (no passwordHash), duplicate email → 409, foreign/missing agent → 404. |
| Seed | `api/prisma/seed.ts` (tsx, registered in `prisma7.config.ts`): 2 companies, ADMIN/AGENT/CUSTOMER per company + 2nd customer in A = 7 users. Demo password `HarborDemo123!` (fictional, all `@*.harbor.test`). Ran twice: `2 companies, 7 users` both times (idempotent ✅). |
| Live verification | 17/17 scripted HTTP checks PASS against running API: logins, /auth/me, /companies/me, scoped agent list, customer→403, no-token→401, wrong password→401, create agent, duplicate→409, forged companyId/role→400, foreign PATCH→404, missing PATCH→404, disable → old token 401 + login 401. Temp agent deleted after; DB back to 2/7. `npm run build` ✅, `npm test` ✅ 1/1 (template spec only). |

Test logins (demo only): `admin@company-a.harbor.test`, `agent@company-a.harbor.test`, `customer@company-a.harbor.test`, `customer2@company-a.harbor.test`, `admin@company-b.harbor.test`, `agent@company-b.harbor.test`, `customer@company-b.harbor.test` — password `HarborDemo123!` for all seeded users.

### Known gaps after Prompt 2
- No tickets/messages/attachments/activity endpoints yet (Prompt 3); composite-FK *role* checks (assignee must be AGENT, customer must be CUSTOMER) are service-level, Prompt 3.
- Automated business-rule tests still template-only; formal ≥5 suite is Prompt 5 (Prompt 2 verified by live scripted checks above, not committed as tests).
- `support_shadow` DB exists locally for `migrate dev` (disposable, not app data).
- npm audit vulnerabilities from scaffold not yet addressed (Prompt 5/6).

> Re-verification: the same Prompt 2 text was sent again after completion. No code was redone; state was re-checked live — `migrate status` up to date, seed re-run idempotent (2/7), build ✅, unit test ✅, 17/17 HTTP checks PASS again, temp agent cleaned. No files changed except this note.

## Prompt 3 — Core REST API, Workflow, SLA & Safe Attachment (done, awaiting review)
| Item | Actual result |
|---|---|
| Endpoints | `POST /tickets` (CUSTOMER, multipart), `GET /tickets`, `GET /tickets/:id`, `GET /tickets/:id/messages`, `GET /tickets/:id/activity`, `GET /tickets/:id/attachment`, `PATCH /tickets/:id/{status,priority,assignee}` (ADMIN/AGENT), `POST /tickets/:id/replies` (AGENT/CUSTOMER-owner), `POST /tickets/:id/notes` (AGENT only). Admins intentionally cannot reply/note (kit's simplest documented choice; in README). |
| Attachment | FileInterceptor limits 5 MiB + 1 file; `MulterExceptionFilter` maps oversize→413, other upload errors→400. Magic-byte check (%PDF-/PNG/JPEG signatures) + extension must match; renamed exe→400, missing→400, two files→400 verified. Stored as private bytea in the create transaction; DTO carries metadata only (no bytes/URL); download is auth+tenant+owner scoped (owner/staff 200 byte-identical, other customer/cross-company 404). |
| List | Validated `ListTicketsDto` (status/priority/agentId/q/sort allowlist incl. id tie-break/page/limit≤50); same scope for rows and count; customer search matches title/description only (internal notes are never searched — notes live in messages, not ticket fields). Forged `companyId`, limit 51, bad sort → 400 verified. |
| Redaction | Customers: messages query filters `kind=PUBLIC` at DB level and DTO omits `kind` entirely; activity DTO omits actor identity; notes never touch the ticket row (no public timestamp move, no first-response). Staff see kind/actor. |
| Workflow/SLA/audit | Every mutation: interactive tx, fresh DB actor re-check, `SELECT … WHERE id AND company_id FOR UPDATE` ($queryRaw parameterized), validate, write, log only on actual change, commit-then-return (socket emit hooks land in Prompt 4 at the same seams). Strict forward transitions only (skip→409); same-value edit is a no-op without log. Customer reply on RESOLVED→OPEN+log in-txn; CLOSED reply/note→409 with nothing stored. SLA 2h/8h/24h UTC from created_at; first agent public reply sets `first_responded_at` once; priority pre-response recomputes from original created_at, post-response frozen; reopen never resets. Assignee: active same-company AGENT or null only (cross-company→400). Assumptions documented in root `README.md`. |
| Verification (actual) | `npm run build` ✅ · `npm test` ✅ 3/3 (new `sla.spec.ts`: deadlines + due-equality/1ms-late edges, + template spec). Live scripted HTTP run: **49/49 PASS** (create/SLA-due, upload negatives, isolation 404s, list/search/pagination, note redaction, first-response once/freeze/recompute, assignee rules, full workflow incl. reopen+closed, download bytes). One boot failure fixed en route: TicketsModule missing AuthModule import for JwtService. Verification rows deleted afterwards (tickets/messages/attachments/logs back to 0). Node printed a pg deprecation warning during $queryRaw-in-transaction use — behaviour correct in all checks; flagged for Prompt 5 investigation. |

### Known gaps after Prompt 3
- No Socket.IO yet (Prompt 4) — mutations return after commit, gateway will emit at those seams; no events fired anywhere.
- Frontend still runs on the localStorage mock (Prompt 4 wires it to this API).
- Concurrency race proof (parallel close-vs-reply) and the formal ≥5 e2e suite: Prompt 5.
- Multer `files:1` + single-field interceptor rejects a second file with 400 (verified); a differently-named second field would surface as MulterError→400 via filter.

## Prompt 4 — Socket.IO Gateway & Frontend UI (done, awaiting review)
| Item | Actual result |
|---|---|
| Deps | api: `@nestjs/websockets@11.2.15`, `@nestjs/platform-socket.io@11.2.15`, `socket.io@4.8.4` (matches Nest 11). web: `socket.io-client@4.8.4`. |
| Gateway | `src/realtime/tickets.gateway.ts` on the same Nest server. **Namespace middleware** (an early `handleConnection` version raced the client `connect` event — agent subscribe was denied and bad tokens briefly “connected”; rewritten to middleware, re-verified). Token from handshake `auth` only, exact `APP_ORIGIN` CORS (+ `dotenv/config` loaded first in `main.ts` so the decorator sees it), DB user re-read on connect/subscribe/**per-socket delivery**. Subscribe by `ticketId` → server-derived `company:<id>:ticket:<id>:public|staff` rooms after tenant+owner check. Controller emits `{ticketId}`-only `ticket:updated` / `ticket:staff-updated` **after** each REST mutation returns (post-commit); notes go to the staff room only. No `io.emit`, no raw rows. |
| Live socket verification | Two-client script (customer + agent + cross-company agent): **13/13 PASS** — subscribes ok/denied correctly, public reply delivered live to customer+agent, internal note delivered staff-only (customer received nothing, REST refetch still excludes it), invalid token rejected at handshake. Script-created rows deleted (tickets/messages back to 0). |
| Agents read tweak | `GET /agents` now ADMIN+AGENT (assignment/filter UI needs it); `POST`/`PATCH` remain ADMIN-only. Scoped + safe DTO unchanged. |
| Frontend | Mock store deleted (`localStorage` users/data gone; grep clean). Real API client (`src/lib/api.ts`, blob download — no JWT in URLs), socket singleton + reconnect handling (`src/lib/socket.ts`). All 5 screens rewritten on plum `#714086`/canvas: Login (seeded test-login helpers per company/role, offline + API-error states), staff Queue (debounced server search, status/priority/assignee filters, allowlisted sort, pagination, SLA badges, skeletons/empty/error), Detail (live refetch on invalidation + resubscribe on reconnect, public/internal composer tabs, locked CLOSED composer, attachment download, staff status/priority/assignee controls, activity drawer), Customer Portal (create w/ client size/type validation + upload progress, own-tickets list, public-only timeline), Agents Admin (create, confirm-before-deactivate/reactivate, company preview = recent tickets). Responsive grids/tables at 375/768/1440 by construction (build + curl smoke verified; no visual browser pass claimed). UI hiding is convenience only — all rules re-checked server-side (verified Prompt 3). |
| Verification (actual) | api `npm run build` ✅ EXIT=0 · web `npm run build` ✅ (8 routes) · api+web prod smoke: `/health` ok, `/login` HTML contains Harbor/TEST LOGINS, servers stopped after. Two-browser steps documented in README (scripted two-client equivalent executed; manual browser pass not claimed). |

### Known gaps after Prompt 4
- Formal automated e2e suite (≥5, incl. two-client socket + race cases as committed tests) = Prompt 5.
- Deploy (migrations/seed order, single-instance WS host, env/CORS/HTTPS) = Prompt 6.
- pg deprecation warning during `$queryRaw` in interactive tx persists (behaviour verified correct repeatedly) — Prompt 5 investigation.
- Bonus email queue only after core (not started).

## Prompt 5 — Automated Tests (done, awaiting review)
| Item | Actual result |
|---|---|
| Harness | `api/test/harbor.e2e-spec.ts` (12 scenarios) + template e2e. `test/e2e-setup-env.ts` hard-refuses any non-`support_test` DATABASE_URL; `e2e-global-setup.ts` runs committed `prisma migrate deploy` on `support_test` only. Fixtures: truncate-all (FK order via CASCADE) + deterministic 2-company/7-user seed inside the spec; truncated again in `afterAll`. Real DB, real gateway, real multipart — no DB mocking. Fake-clock: SLA boundaries via stored-instant manipulation (due == responded → MET; +1ms → LATE; awaiting past due → LATE) plus unit tests with injected `now`. Script: `npm run test:e2e` (NODE_OPTIONS=--experimental-vm-modules needed for Prisma 7 under Jest; `--runInBand` for deterministic single-DB use). Two harness fixes en route: pinned `@nestjs/jwt@^11` (v12 was ESM-only, broke Jest/CJS and mismatched Nest 11) + Jest `moduleNameMapper` for generated-client `.js` imports. |
| Coverage (12) | 1 cross-company 404s (detail/messages/activity/attachment) + scoped list totals · 2 customer ownership 404/403 + forged role/companyId → 400 · 3 workflow transitions/reject-skips/reopen+audit · 4 CLOSED 409s store nothing · 5 SLA 2/8/24h, note ≠ first response, due-edge MET/LATE, priority recompute/freeze · 6 PDF/PNG/JPG accepted + byte-identical private downloads, oversize 413, wrong signature 400, two files 400 · 7 assignment rules (cross-company/inactive 400, valid+audit, unassign) · 8 search/filter/sort/pagination + scoped count + invalid params 400 · 9 socket handshake/subscribe scope/public-vs-staff events + zero customer note leakage · 10 revocation: REST 401 + socket disconnected at next delivery with no event · 11 close-vs-reply race: exactly one consistent outcome (asserted invariant both ways) · 12 concurrent first responses: both stored, `first_responded_at` single/stable value. |
| Results (actual) | `npm run test:e2e` ✅ **13/13 passed** (12 acceptance + template), exit 0. `npm test` ✅ 3/3 unit. `npm run build` ✅. `support_dev` untouched throughout (2 companies / 7 users / 0 tickets before and after); `support_test` truncated to 0/0/0 after suite. |
| Responsive notes (375/768/1440) | No new overflow fixes required this phase. Layouts from Prompt 4 already guard the breakpoints: queue table `min-w-[820px]` inside `overflow-x-auto` (scrolls inside its card at 375px instead of blowing out the page), detail controls wrap, customer/agents forms stack below `sm`/`lg`, shell nav wraps full-width under the header on mobile, composer/inputs use ≥44px targets. Verified by build + class review + prod curl smoke — **not** a pixel-level device pass (no browser tooling in this environment); manual 375/768/1440 visual check remains a Prompt 6 deploy-smoke item. |
| Known warnings | pg `client.query` deprecation warning still emitted during `$queryRaw` in interactive tx (Prompt 3 note) — all lock/race tests pass against it; investigate adapter config in Prompt 6 hardening. ExperimentalWarning for VM Modules is expected with the e2e flag. |

## Prompt 6 — Deploy Sequence, Smoke Test, README & Submission Prep (done locally; hosted deploy pending user accounts)
| Item | Actual result |
|---|---|
| Pre-flight | Prompt 5 re-verified before deploy work: build ✅, e2e 13/13 ✅, unit 3/3 ✅. |
| Hygiene | No `.env` tracked (gitignore verified), `ticket-assessment-kit/` untracked (reference-only, contains private links), staged-content scan found no secret/key patterns, no upload dumps in repo (attachments are DB bytea). |
| Deploy sequence (executed locally on fresh `support_smoke`) | `createdb support_smoke` → `prisma migrate deploy` ✅ (1 migration, never dev/reset) → `prisma db seed` ✅ (2 companies/7 users) → API `start:prod` with smoke DATABASE_URL ✅ `/health` ok → web `npm run build` ✅ + `start` ✅. Smoke DB dropped afterwards; `support_dev` untouched (2/7/0). Root `docker-compose.yml` added (Postgres 17 only). Hosted steps/envs documented in README “Deployment (exact order)”. |
| Smoke results (actual, local prod-like) | HTTP script **18/18 PASS**: ADMIN/AGENT/CUSTOMER logins, upload+byte-identical download, cross-company 404, other-customer 404, cross-company download 404, list filter/pagination, note REST redaction, CLOSED walk + reply 409, all 4 web routes 200. Socket script **6/6 PASS**: subscribes, public reply live to customer without refresh, staff-updated to agent eyebrows, customer zero note events. Responsive 375/768/1440 visual pass **not** device-verified (no browser tooling here) — construction is responsive; manual check on live demo remains (README checklist). |
| Commits | 7 meaningful local commits created (scaffold → db/auth/seed → tickets → realtime → web → tests → docs), plus this final docs commit. Nothing pushed (no remote configured); no secrets committed. |
| README | Covers setup/migrate/seed commands, test credentials, schema + composite tenant integrity, SLA priority-change/reopen/attachment assumptions, realtime design + two-browser steps, actual test/smoke results, deployment order, known gaps (bonus email not implemented, pg warning, single-instance sockets, manual viewport check). |

### Remaining manual actions for the submitter (cannot be done from here — no hosting accounts/credentials)
1. Create hosted PostgreSQL; set API env (`DATABASE_URL` direct, long-random `JWT_SECRET`, `PORT`, `APP_ORIGIN=https://<web>`); run `prisma migrate deploy` then one-off `prisma db seed`.
2. Deploy API (`npm run build && npm run start:prod`, WSS-capable single instance) and Web (`NEXT_PUBLIC_API_URL=https://<api>` set **before** build).
3. Run the incognito smoke checklist on the live URLs incl. a manual 375/768/1440 viewport pass.
4. `git push` this repo to your provider; submit **both** repo + live-demo links via the invitation channel (never a private/kit link); keep the demo online until the interview.

## Post-Prompt 6 redesign — implemented from web/stitch (supersedes plum)
- Restored the exact Stitch design tokens in `web/tailwind.config.ts` (coral `#D43A2C`, canvas `#F7F5F8`, navy `#0B1221`, PT Serif/Sans/Mono) — the earlier plum remap is gone from code (grep clean); reuses Stitch CSS helpers already in `globals.css` (`.btn-world-class`, `.table-card-shadow`, `.quick-accounts-glass`) + added `.card-shadow`.
- Rebuilt all five screens 1:1 from the Stitch desktop/mobile files: login split-card (navy panel, glass quick-accounts segmented switcher, notched inputs, offline toast); top shell (company badge, role pill, nav tabs, live-socket pill, logout); queue (serif headline, toolbar card, summary strip, mono uppercase table, in-card pagination, skeleton rows, mobile cards); detail (title bar pills, message cards with role chips, slate internal-note cards, sticky segmented composer, workflow card + audit timeline rail, closed banner); customer portal (list + conversation panes, resolved notice, create-ticket modal with dropzone, mobile list→detail views); agents (roster pills + search, table card, Add/confirm modals, collapsible activity log).
- Fidelity deviations (deliberate, backend-driven): no fake notifications/KPIs, no staff “New Ticket” button (customers create), JWT pill instead of mock “SSO”, no Workload column (no per-agent API), activity log shows real recent tickets, company names/IDs from API instead of mock data.
- Verification: `npm run build` ✅ EXIT 0 (twice; first prod-server smoke hit a pre-existing `next dev` on :3000 sharing `.next` — left untouched, smoke rerun on :3101: all routes 200, Stitch login markers present). User should restart their :3000 dev server to clear the stale prod `.next` it now shares.

## Exact-clone pass (10 Stitch files audited template-by-template)
- Queue: exact Stitch sort menu (Updated / SLA Due soonest / Priority highest — API allowlist extended with `firstResponseDueAt:asc` + `priority:asc`), icon-style priority, table-variant status badges, dashed `person_off` unassigned avatar, mono SLA countdown text (`SlaText` incl. pulsing breached dot), subject subline `SLA Target: …`, hover arrow on Updated, due-soon summary pill, exact mobile card template (id+priority/status row, assignee|SLA divider, SLA-target/updated footer).
- Detail: Stitch custom dropdowns for Status/Priority/Assignee (dot/bar/avatar menu items with checks; invalid forward-only statuses disabled), fixed message avatars (initials circles; removed duplicated name rendering).
- Customer: exact Stitch list-item template (id chip, priority-bars chip, tinted status pill with icons, SLA chip, chevron on active, coral left-border active card) and detail-header status/priority treatment.
- Agents: real Workload column (bar + `{n} open`, coral≥6/warning≥3/success) from new scoped `GET /agents/workload` endpoint; toolbar chip restored to real open-assigned total.
- Verification: api build ✅ + e2e 13/13 ✅ · web build ✅ · smoke on :3102/:4000 all routes 200, workload endpoint live, SLA sort 200. (Preview/state toggle strips in the Stitch files are design-inspection scaffolding and were intentionally not cloned into the real app.)

## Final status
- Prompts 0–6 complete as far as executable in this environment. Open items are only the hosted deployment + manual viewport/push/submit steps above, and the optional bonus email queue.
