# 03 — Postgres Schema, Constraints & Seed
**Status:** Done, with changes (see Close-Out Report)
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
- **Decision:** Host the web app on Vercel, Postgres on Supabase and the worker on Render, all on free plans. — **Why:** Checked 2026-12-26. Railway's trial has $3.42 and 19 days left, and we expect to use $3.20 to $3.80 in that time. That leaves no margin for up to 5 days of building plus the 14-day review.
- **Decision:** Put all three in Singapore (Vercel `sin1`). — **Why:** Every event makes several database trips, so they belong together. Vercel and Supabase also offer Mumbai, but Render's closest region to India is Singapore.
- **Decision:** Run the worker as a free Render web service with a small health page. — **Why:** Render has no free background workers. It is still its own process, as `CLAUDE.md` requires.
  - It sleeps after 15 minutes without incoming traffic, so a Supabase Cron job calls the health page every 10 minutes.
  - One service running all month uses at most 744 of the 750 free hours, so no other free Render service can stay on beside it.
  - Render may restart it at any time, or suspend it for unusually heavy outside traffic. Events are still saved, and deliveries wait in Postgres until it is back.
- **Decision:** The web app connects through Supabase's transaction pooler (port 6543), with at most 5 connections per instance. The worker, migrations and scripts use the session pooler (port 5432). — **Why:** Vercel can start many instances during a burst. The session pooler allows 15 connections by default, while the transaction pooler accepts 200 clients. Render needs a pooler too, because Supabase's direct address is IPv6 only.
  - **Tested in step 11:** Prisma sets a session option and reads through cursors, which could have failed on a transaction pooler. `check:ingest` passed three times through it from a laptop, and three times on the live Vercel site in step 12. If it ever fails under load, the fallback is the session pooler everywhere, with a bigger pool and fewer connections per instance.
- **Decision:** Turn off Supabase's Data API. — **Why:** It can expose tables in `public` over the internet, and `sources` holds the signing secrets. We only use Postgres directly.
- **Decision:** Accept webhooks up to 4.5 MB. — **Why:** That is Vercel's limit on the free plan, and larger requests get a `413` before our code runs. Typical Stripe and Shopify events are far smaller, but GitHub can send up to 25 MB. List it as a known limitation in the README.
- **Decision:** Use the Supabase database only for the live site, and a local Postgres for development. — **Why:** Local tests and seeds would otherwise change what reviewers see.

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
5. *(Done)* **Me, by hand:** create a Render account, connect it with `/mcp`, and give Vercel and Render access to the private GitHub repo.
6. *(Done)* Point the local `.env` at a local Postgres, then migrate and seed it. Check that `npm run check:ingest` passes there.
7. *(Done)* Write `worker/index.ts` and `npm run worker`. For now it only logs a heartbeat after a successful `SELECT 1`, and exits cleanly on `SIGTERM`.
8. *(Done)* Set Node 24 in `package.json` (`engines`), and rerun the checks on it. Prisma 8 supports Node 22, 24 and 26, but not 25.
9. *(Done)* Make the seed use the same mock address as Plan 06 (`/api/mock-apps/[appId]`). Refuse to seed when the database or `APP_URL` isn't local with the default `whsec_dev_…` secrets, because anyone who reads the repo could forge events with them.
10. *(Done)* Get the code ready for the three hosts, and rerun every check locally:
    - **`src/prisma/db.ts`:** at most 5 connections, a verified TLS connection to Supabase (its CA certificate goes in `DATABASE_CA_CERT`), and Vercel's `attachDatabasePool`, because idle timers stop while an instance is suspended.
    - **`worker/index.ts`:** a health page on `PORT` that answers `200` while the loop is running, and `503` if it has been stuck for 2 minutes. It needs no database, so a database outage doesn't also restart the worker.
    - **`vercel.json`:** region `sin1`.
11. *(Done)* Create the Supabase project in Singapore with the Data API off and TLS required. Save its address, CA certificate and new webhook secrets in `.env` with a `LIVE_` prefix, then migrate and seed it. Run the local app against it through the transaction pooler, and check that `check:ingest` passes.
12. *(Done)* Create the Vercel project from `main`, with the database address, `APP_URL` and the three `LIVE_` webhook secrets. Seed Supabase again with the real `APP_URL`, because step 11 used a placeholder address for the demo apps. Never seed on every deploy, because it resets the demo apps to healthy. Live at https://missing-event.vercel.app. Also removed the `anon` and `authenticated` roles' access to our tables, so they stay private even if the Data API is turned back on.
13. *(Done)* Create the Render web service in Singapore from `main`. Build with `npm ci`, start with `npm run worker`, and use the health page as its health check. Then add the 10-minute Supabase Cron job that keeps it awake. Runs as `missing-event-worker` (https://missing-event-worker.onrender.com), and the timer is the Cron job `keep-worker-awake`. It shares its 750 free hours a month with the other services in that Render workspace. To change the database password, reset it in Supabase, then update `.env`, Vercel (remove and re-add the variable, because a sensitive one can't be edited) and Render.
14. *(Done)* When every live check passes, delete the Railway Postgres so it stops using credit. It held only seed data, and its storage volume had to be deleted separately.

Run migrations by hand before pushing code that needs them. A Vercel build must not run them, because preview builds would change the live database.

Ask me before each of steps 11 to 14.

## Verification Plan
- **Automated checks:** Run migration on fresh DB; run `npm run db:seed` twice to prove idempotency; run a quick script proving duplicate `(source_id, external_id)` is rejected by Postgres.
- **Live check:**
  - The Vercel address loads on a laptop and a phone.
  - The worker still logs heartbeats after 30 minutes with no other traffic, and comes back by itself after a restart.
  - After 15 idle minutes, the first webhook is accepted.
  - An event signed with an old `whsec_dev_…` secret gets `401`.
  - Supabase's public API returns no data for `sources`.
  - After a day, usage on all three dashboards is on course to stay inside the free limits.
- **Manual checks:** Inspect tables and indexes in Postgres/Prisma Studio.

## Close-Out Report
- **Done:** Five tables with their unique rules and indexes, the first migration, one shared database client and a seed that is safe to rerun. The site is on Vercel, Postgres on Supabase and the worker on Render, all in Singapore on free plans. The worker only sends heartbeats until Plan 05.
- **Changed:** We moved off Railway before launch, because its trial credit would not cover the build plus 14 days of review. The Railway database is deleted. The database client lives in `src/prisma/db.ts`, and `lib/db.ts` re-exports it.
- **Verified:**
  - `npm run typecheck`, `npm run lint` and `npm test`.
  - `npm run check:ingest` against a local database, Supabase and the live site.
  - All four pages load at 1440 px and 390 px, with no sideways scroll on a phone-size screen.
  - The first webhook after more than 15 idle minutes was accepted in 1.8 seconds.
  - Webhooks signed with the old default secrets got `401`.
  - Supabase's public API returned no data, even with the admin key.
  - After a restart, the worker's heartbeats carried on without a gap.
  - For 34 minutes with only the 10-minute timer calling it, the worker kept its 30-second rhythm. We compared heartbeats at the start and end, and did not read the log in between.
- **Not checked yet:** Usage on the three dashboards after a full day, and the site on a real phone.
- **Design:** The database enforces the rules, so a bug in the app cannot save an event twice or create a second delivery for the same app.
- **Manual checks for user:** Open the site on a phone. After a day, compare usage with the free limits on Vercel, Supabase and Render.
- **CLAUDE.md updates proposed:**
  - Pushing to `main` deploys the site and the worker. Run migrations by hand first.
  - The site uses port 6543. The worker, migrations and scripts use port 5432.
  - Never seed the live database on deploy, because it resets the demo apps.
