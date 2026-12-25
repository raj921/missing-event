# 03 — Postgres Schema, Constraints & Seed
**Status:** Review
**Branch:** plan-03-database

## Request
Set up Postgres with Prisma, create all 5 core tables in one initial migration with strict uniqueness and worker-polling indexes, and add an idempotent development seed script.

## Goal
Postgres acts as the durable single source of truth enforcing inbound deduplication, per-app delivery uniqueness, raw payload preservation, and fast indexed worker polling.

## Out of Scope
- Ingestion HTTP routes (Plan 04) or background delivery worker (Plan 05)
- Switching the screens off sample data (Plan 06), or any new screen work

## Decisions
- **Decision:** Single unified `events` table across all sources (`stripe`, `shopify`, `github`, and future services) instead of per-source tables. — **Why:** Adding two new services next month requires zero schema migrations.
- **Decision:** Derive Outage Reports via indexed queries over `deliveries` and `attempts` instead of a separate denormalized `outages` table. — **Why:** Eliminates state drift when events auto-recover or get bulk-replayed.

- **Decision:** `apps.retry_profile` picks the retry schedule; the schedules themselves live only in `worker/backoff.ts` (Plan 05). — **Why:** Real apps need about an hour of retries, the built-in demo apps need about a minute, and one source of truth stops the two drifting apart.
- **Decision:** Every attempt records its `trigger` (`auto | replay`). — **Why:** Without it, an event that healed itself and one Riya resent look identical, so "auto-recovered" would be a guess.
- **Decision:** Run everything in one Railway project: the existing Postgres, a `web` service and a `worker` service. — **Why:** The database is already there. From a laptop each query takes about 280 ms, which made the 100-event test take 7.1 s of its 10 s limit. Next to the database it should take well under a second.
- **Decision:** Put `web` and `worker` in US East (`us-east4-eqdc4a`), and reach Postgres over Railway's private network. — **Why:** The database volume is in US East (Virginia). Private traffic also has no egress charge.
- **Decision:** Upgrade to Railway's Hobby plan before the deploy: $5 a month, with $5 of usage included. — **Why:** Checked 2026-12-26.
  - **Trial (what we have now):** 19 days and $3.42 left, shared with two other projects. When either runs out, everything stops. That can't cover the 14-day review.
  - **Free:** `web` sleeps after 5 to 10 idle minutes, and the first request to a sleeping service can return a 502, so a webhook could be refused. It allows one project, and we have three.
  - **Hobby:** services stay on, and a crashed worker can always restart. Needs a credit card.
  - **Expected cost:** about $5 to $6 a month. Measured memory is about 0.13 GB for Postgres, 0.17 GB for `web` and 0.18 GB for a worker-sized process, at $10 per GB a month, plus a little CPU. The other two projects share the same $5.
- **Decision:** Set a usage email alert at $8, and no hard limit. — **Why:** A hard limit takes every service offline when it is reached, in the middle of the review.
- **Decision:** Use the Railway database only for the live site, and a local Postgres for development. — **Why:** Local tests and seeds would otherwise change what reviewers see.

## Context
- **Skills / Docs:** `CLAUDE.md`, Prisma docs/skills, and the fields the finished screens show (`lib/sample-events.ts`, `app/apps/app-form.tsx`).
- **Files to read / touch:** `src/prisma/contract.prisma`, `migrations/app/*`, `src/prisma/seed.ts`, `src/prisma/db.ts`, `worker/index.ts` (heartbeat only), `package.json`.

## Design
- **Principle:** Enforce invariants at the database layer so application bugs cannot duplicate events or corrupt delivery state.
- **Data Model (5 Tables):**
  1. `sources`: `id`, `slug` (unique: `stripe`, `shopify`, `github`), `name`, `signing_secret`, `created_at`
  2. `events`: `id` (UUID/ULID), `source_id` (FK -> `sources`), `external_id`, `type`, `customer_ref` (nullable string), `headers` (`JSONB`), `raw_body` (`TEXT`), `received_at` (`TIMESTAMPTZ`, default `now()`) — **`UNIQUE(source_id, external_id)`**
  3. `apps`: `id`, `name`, `url`, `is_active` (default `true`), `timeout_ms` (default `5000`), `max_concurrency` (default `5`), `retry_profile` (`standard | demo`, default `standard`), `mock_mode` (nullable: `healthy | fail_500 | slow_timeout`), `created_at`
  4. `deliveries`: `id`, `event_id` (FK -> `events`), `app_id` (FK -> `apps`), `status` (`pending | delivering | delivered | dead`), `attempt_count` (default `0`, attempts started in the current run), `trigger` (`auto | replay`, default `auto`), `next_attempt_at` (`TIMESTAMPTZ`), `locked_until` (nullable `TIMESTAMPTZ`), `lease_token` (nullable UUID, new on every claim), `last_error` (nullable `TEXT`), `created_at`, `updated_at` — **`UNIQUE(event_id, app_id)`**
  5. `attempts`: `id`, `delivery_id` (FK -> `deliveries`), `attempt_number` (restarts at 1 on replay; order the timeline by `started_at`), `trigger` (`auto | replay`), `started_at` (`TIMESTAMPTZ`), `duration_ms`, `status_code` (nullable int), `error_type` (nullable: `timeout | connection_refused | http_5xx | http_4xx | network_error | blocked_address | worker_crash`), `error_message` (nullable `TEXT`), `response_body` (nullable `TEXT`, capped at 4KB in writer)
- **Indexes:**
  - `deliveries(app_id, status, next_attempt_at)` (fast per-app worker claim)
  - `deliveries(status, locked_until)` (fast expired-lease crash recovery)
  - `attempts(delivery_id, started_at DESC)` & `attempts(started_at DESC)` (fast event timeline & outage grouping)
  - `events(received_at DESC)` (fast event list pagination)
- **Flow:** Single singleton Postgres client in `lib/db.ts` (cached on `globalThis` in dev to prevent connection exhaustion). Seed script upserts 3 sources (`stripe`, `shopify`, `github`) and 2 built-in target apps (`Orders App`, `Analytics & Notifications App`), both with `retry_profile = 'demo'`.
- **Invariants:** Enforces #2 (Inbound Idempotency) and #7 (raw payload preservation via `TEXT`).
- **Failure Modes:**
  - Storing parsed JSON instead of `raw_body` breaks HMAC verification and exact replay -> stored strictly as `TEXT`.
  - Missing partial/composite index on `deliveries` causes table scans as rows grow -> indexed from day one.
- **Trade-offs:** Prisma + raw SQL (`$queryRaw`) for `FOR UPDATE SKIP LOCKED` in Plan 05 -> keeps typed queries everywhere while unlocking exact Postgres locking primitives where needed.

## Implementation Steps
1. *(Done)* Initialize Prisma 8 and write `src/prisma/contract.prisma` with all 5 tables, constraints, and indexes.
2. *(Done)* Create and apply the initial migration (`init`).
3. *(Done)* Create singleton client `src/prisma/db.ts`, exported from `lib/db.ts`.
4. *(Done)* Write idempotent `src/prisma/seed.ts` seeding the 3 sources and 2 default built-in target apps.
5. **Me, by hand:** upgrade Railway to Hobby and add the card, then set the $8 usage email alert.
6. *(Done)* Point the local `.env` at a local Postgres, then migrate and seed it. Check that `npm run check:ingest` passes there.
7. *(Done)* Write `worker/index.ts` and `npm run worker`. For now it only logs a heartbeat after a successful `SELECT 1`, and exits cleanly on `SIGTERM`.
8. *(Done)* Set Node 24 in `package.json` (`engines`), and rerun the checks on it. Prisma 8 supports Node 22, 24 and 26, but not 25.
9. *(Done)* Make the seed use the same mock address as Plan 06 (`/api/mock-apps/[appId]`). Refuse to seed when the database or `APP_URL` isn't local with the default `whsec_dev_…` secrets, because anyone who reads the repo could forge events with them.
10. Create `web` and `worker` from the GitHub repo's `main` branch, both in US East:
    - **Both:** `DATABASE_URL` references the Postgres service's private address. Serverless (sleep) is off and the restart policy is `Always`.
    - **`web`:** starts with `npm start`. Pre-deploy command `npx prisma db migrate --no-advance-ref`, so a failed migration stops the deploy. Health check on `/`, which needs no database, so a database outage doesn't also restart the app. Give it a public `*.up.railway.app` address.
    - **`worker`:** starts with `npm run worker`, with no public address.
11. Set `APP_URL` and three new random webhook secrets on `web`, then run the seed once on Railway. Never run it on every deploy, because it resets the demo apps to healthy.

Ask me before steps 10 and 11.

## Verification Plan
- **Automated checks:** Run migration on fresh DB; run `npm run db:seed` twice to prove idempotency; run a quick script proving duplicate `(source_id, external_id)` is rejected by Postgres.
- **Live check:**
  - The Railway address loads on a laptop and a phone.
  - The worker still logs heartbeats after 30 minutes with no traffic, and restarts by itself after a forced exit.
  - After 15 idle minutes, the first webhook is accepted with no 502.
  - An event signed with an old `whsec_dev_…` secret gets `401`.
  - After a day, Railway's usage page agrees with the expected cost.
- **Manual checks:** Inspect tables and indexes in Postgres/Prisma Studio.

## Close-Out Report
*(Pending build)*
- **Done:** 
- **Verified:** 
- **Design:** 
- **Manual checks for user:** 
- **CLAUDE.md updates proposed:** 
