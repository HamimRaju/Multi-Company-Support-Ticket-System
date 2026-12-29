# Harbor Support — Multi-Company Support Ticket System

Next.js (`web/`) + NestJS (`api/`) + PostgreSQL (Prisma 7 migrations), TypeScript both sides.
Single API instance for the demo; no Redis. Live Socket.IO updates and the wired frontend are included (see Real-time below).

**Live deployment:** frontend https://multi-company-ticket-support.vercel.app · backend https://multi-company-support-ticket-system.onrender.com (`GET /health` → `{"status":"ok"}`)

## Folder structure

```
api/                         NestJS backend
  prisma/                    schema.prisma, migrations/, seed.ts (users), seed-demo-data.ts (fictional tickets)
  src/auth|agents|companies|tickets|realtime|health|prisma/
  test/                      isolated-DB e2e suite (support_test only)
web/                         Next.js frontend
  src/app/(auth)/login, src/app/(app)/{tickets,my-tickets,agents}
  src/components/            AppShell, LoginForm, TicketQueue, TicketDetail, CustomerPortal, AgentsAdmin, ui
  src/lib/                   api.ts (REST + token store), socket.ts, types.ts, utils.ts
docs/                        FINAL_PROJECT_AUDIT.md, FINAL_SUBMISSION_REPORT.md, COMPANY_ASSIGNMENT_AUDIT.md
docker-compose.yml           local PostgreSQL 17 only (api/web run on the host)
```

## Local setup

Prerequisites: Node 24, PostgreSQL 17 (Homebrew `brew install postgresql@17 && brew services start postgresql@17`,
or Docker — see `api/.env.example`).

```sh
# databases (separate dev/test — never share)
createdb support_dev; createdb support_test

# api
cp api/.env.example api/.env   # set DATABASE_URL (dev), JWT_SECRET, PORT=4000, APP_ORIGIN
cd api && npm install
npx prisma migrate dev         # create/apply migrations on support_dev
npx prisma db seed             # idempotent fake seed
npm run build && npm run start:prod   # http://localhost:4000/health

# web
cp web/.env.example web/.env.local   # NEXT_PUBLIC_API_URL=http://localhost:4000
cd web && npm install && npm run dev
```

## Synthetic test logins (demo only)

Password for every seeded account: `HarborDemo123!`

| Company | ADMIN | AGENT | CUSTOMER |
|---|---|---|---|
| A | admin@company-a.harbor.test | agent@company-a.harbor.test | customer@company-a.harbor.test (+ customer2@…) |
| B | admin@company-b.harbor.test | agent@company-b.harbor.test | customer@company-b.harbor.test |

On the login page, picking a quick test account (either company, any role, incl. Company A's second customer) **only prefills** the email/password fields — authentication happens only when you click **Sign in**. Company A and Company B accounts are fully isolated: use them to verify cross-company `404`s (see Real-time steps below).

### Demo data (fictional tickets)

After `prisma db seed` has created the users above, seed the realistic demo dataset — 14 fictional tickets for Company A/B with public conversations, staff-only internal notes, and activity history:

```sh
cd api && npm run db:seed:demo     # tsx prisma/seed-demo-data.ts — insert-only & idempotent by (companyId, title)
```

It never touches users/companies/passwords and skips tickets that already exist, so re-runs are safe. **Never run seeds/migrations against an unexpected database** — the e2e suite additionally hard-refuses any database whose name does not end in `_test`.

### Environment variables (no secrets — see `.env.example` files)

| Where | Variable | Purpose |
|---|---|---|
| `api/.env` | `DATABASE_URL` | PostgreSQL connection string (direct, non-pooled for migrations) |
| | `JWT_SECRET` | Long random JWT signing secret (required; API refuses to start without it) |
| | `PORT` | API port (default `4000`) |
| | `APP_ORIGIN` | Exact frontend origin for REST + Socket.IO CORS |
| | `DATABASE_SSL_ROOT_CERT` (optional) | Path to the hosted-DB CA cert; remote hosts fail closed without verified TLS |
| | `SHADOW_DATABASE_URL` (optional) | Disposable shadow DB for `migrate dev` |
| `web/.env.local` | `NEXT_PUBLIC_API_URL` | Browser-visible API base URL — baked in at **build** time; rebuild after changing |

## Permission matrix (enforced server-side)

Identity (`companyId`, `role`, `active`) is re-read from the DB on every protected request;
client-supplied `companyId`/`role` are rejected by DTO whitelisting. Cross-company or
non-owner ticket access is always `404`.

- **ADMIN** (own company): manage agents, list/read own-company tickets, set status/priority/assignee.
- **AGENT** (own company): list/read, public replies, internal notes, set status/priority/assignee.
- **CUSTOMER**: create tickets (own), list/read/download/reply on own tickets only; public messages only.

Admins do not post public replies or internal notes in this MVP (agent's job); documented choice per kit.

## Data model & key decisions

- Composite tenant FKs: tickets/messages/attachments/activity_logs reference
  `users(company_id,id)` / `tickets(company_id,id)`, so cross-company references are impossible at DB level.
- All ticket mutations run in one transaction with `SELECT … WHERE id AND company_id FOR UPDATE`,
  re-check the actor, then write changes + `activity_logs` (only on actual change) before commit.
- Workflow: `OPEN → IN_PROGRESS → RESOLVED → CLOSED` only. Customer reply on `RESOLVED`
  reopens to `OPEN` in the same transaction (logged). `CLOSED` rejects replies and notes (`409`).

### SLA assumptions

- Targets are UTC calendar hours from `created_at`: HIGH 2h, MEDIUM 8h, LOW 24h (no business hours in brief).
- First response = first **agent public** reply. Internal notes and customer replies never count.
- Priority change before first response recomputes the deadline from the **original** `created_at`;
  after the first response the deadline is frozen. Reopen does not reset the SLA.
- Exactly at the deadline is on time; strictly after is late (`slaState: MET | LATE | AWAITING_FIRST_RESPONSE`).

### Attachments

- Exactly one file at create: PDF/PNG/JPG (magic-byte verified, extension must match), ≤ 5 MiB.
- Stored as private `bytea` in PostgreSQL — no public path/URL. Metadata only in ticket DTOs;
  download via authenticated `GET /tickets/:id/attachment` (tenant + owner scoped, `404` otherwise).

## Tests (actual results — re-verified 2026-12-29 for final submission)

```sh
cd api && npm test           # unit: 3/3 ✅ (SLA deadlines/edges + template)
cd api && npm run test:e2e   # acceptance: 13/13 ✅ on LOCAL isolated support_test DB only (12 scenarios + template)
cd api && npm run build      # ✅ nest build
cd web && npx tsc --noEmit   # ✅ strict typecheck
cd web && npm run build      # ✅ 8 routes prerendered
cd api && npx prisma validate # ✅ schema valid
```

Known checker caveats (pre-existing, not hidden): `tsc --noEmit` over the API's full
`tsconfig.json` (which includes `test/`) reports 3 type errors confined to
`test/harbor.e2e-spec.ts` (`INestApplication<App>` typing) — `src/` itself is clean and
`nest build` (which excludes tests) passes. `eslint` over `api/src` reports pre-existing
Prettier formatting drift plus a few unsafe-`any` findings (mostly in tests); no mass
reformat was done at submission time. The web app has **no ESLint config**, so
`next lint` interactively prompts to set one up — use `tsc --noEmit` + `next build`
(which runs its type check) as the web gate.

The e2e suite runs against the isolated `support_test` DB only (real DB/socket/uploads/races;
it refuses any other database — see `api/test/e2e-setup-env.ts`). Coverage: cross-company
404s, customer ownership, workflow/reopen/closed, SLA edges, attachment accept/reject/download,
assignment, list/search/pagination, socket isolation, revocation, close-vs-reply and
first-response races. See `PROGRESS.md` for the full evidence log.

## Deployment (exact order)

1. **Hosted PostgreSQL** — create the database; keep its **direct** connection string
   (Prisma migrations need a direct connection, not a pooled one).
2. **Migrate** (never `migrate dev`/`reset` against a deployed DB):
   `cd api && DATABASE_URL=<direct-url> npx prisma migrate deploy`
3. **Seed once** (idempotent; fictional data only):
   `DATABASE_URL=<direct-url> npx prisma db seed`
   Then optionally the fictional demo tickets: `DATABASE_URL=<direct-url> npm run db:seed:demo`.
   (Current live deployment: frontend on Vercel, API on Render against Supabase PostgreSQL — see URLs at the top.)
4. **API** — set env `DATABASE_URL`, `JWT_SECRET` (long random), `PORT`, `APP_ORIGIN=https://<web-origin>`;
   build `npm run build`, start `npm run start:prod`. Single instance (Socket.IO rooms are in-memory);
   the host must support WebSockets (WSS) and long-lived processes. Verify `GET /health`.
5. **Web** — set `NEXT_PUBLIC_API_URL=https://<api-origin>` **before** `npm run build`, then `npm run start`.
   `NEXT_PUBLIC_*` values are baked in at build time.
6. Smoke-check with the incognito steps below, then keep the demo online until the interview.

Local Docker Postgres alternative: `POSTGRES_PASSWORD=... docker compose up -d` (see `docker-compose.yml`).

### Live smoke test (incognito) — checklist + recorded results (local prod-like run, 2026-12-26)

Executed against a fresh DB through the exact sequence above (`migrate deploy` → seed → API → web):

- ADMIN / AGENT / CUSTOMER logins ✅ · cross-company 404 ✅ · same-company other-customer 404 ✅
- PNG ≤5MB upload + authorized byte-identical download ✅ · cross-company download 404 ✅
- Server list filter/pagination ✅ · internal-note REST redaction ✅ · CLOSED walk + reply 409 ✅
- Two socket clients: public reply live without refresh ✅ · note → staff-only event, customer zero events ✅
- Web pages `/login /tickets /my-tickets /agents` serve 200 ✅
- **Not device-verified here:** 375/768/1440 visual pass (no browser tooling in this environment) —
  responsive construction (stacking grids, in-card table scroll, ≥44px targets) is in place;
  do a quick manual viewport check on the live demo before submitting.

### Real-time (Socket.IO)

- Same Nest server handles REST + gateway (single instance, no Redis).
- Token travels in the handshake `auth` field only (never the URL); namespace middleware
  verifies it and re-reads the DB user before `connect` completes. CORS is the exact `APP_ORIGIN`.
- Clients subscribe with `{ ticketId }` only; the server joins server-derived rooms
  `company:<id>:ticket:<id>:public` (owner + staff) and `…:staff` (staff only) after a
  tenant/owner check. Every delivery re-checks DB eligibility per socket.
- After a REST commit, the server emits only `{ ticketId }` invalidations:
  `ticket:updated` (public room) and `ticket:staff-updated` (staff room, internal notes).
  Clients refetch through the scoped REST API — deduped by server truth. No global emits, no row bodies.

**Two-browser verification (exact steps):**
1. Run api (`:4000`) + web (`:3000`). In Browser 1 sign in as **Customer A**, create a ticket with an attachment.
2. In Browser 2 (separate profile/incognito) sign in as **Agent A**, open the same ticket from the queue.
3. Agent A sends a **public reply** → Customer A's timeline updates **without refresh**.
4. Agent A switches to **Internal note** and adds a note → Agent A sees the staff-only item live;
   Customer A receives **nothing** (no text, count, preview, or hint) even after refresh.
5. Role-swap check: Customer A replies publicly → Agent A sees it live; responding on a
   RESOLVED ticket reopens it in both browsers.
6. Cross-company: in Browser 2 sign in as **Agent B** and open Customer A's ticket URL directly
   → “Ticket not found” (404); likewise Customer A2 sees the same 404 on Customer A's ticket.
7. Disconnect check: log out (or disable the agent as Admin) — the live socket drops and
   further writes are rejected; reconnecting re-subscribes and refetches missed history.

## Known gaps

- Bonus queued email is **not implemented** (core-first gating; would slot in as a
  DB-backed outbox + worker after commit, template only until then).
- pg deprecation warning when running `$queryRaw` inside interactive transactions
  (behaviour verified correct by lock/race tests; adapter config hardening TODO).
- Manual visual pass at 375/768/1440 on the live demo still to do (see smoke checklist).
- Single-instance Socket.IO (no Redis adapter) — fine for the demo; scale-out would need it.
