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
- **Decision:** Host Postgres on Supabase's free plan, the worker on Fly.io and the web app on Vercel, and deploy a bare version in this plan. — **Why:** Checked 2026-12-25. Render has no free background workers and its free web services sleep after 15 minutes without inbound traffic. Fly.io's free plan covers $5 of usage a month once a card is added, and one always-on 512MB machine costs $3.69. Neon's free 100 CU-hours last about 400 hours at 0.25 CU, which a constantly polling worker would use up in 17 days; Supabase only pauses a free project after a week of inactivity.

## Context
- **Skills / Docs:** `CLAUDE.md`, Prisma docs/skills, and the fields the finished screens show (`lib/sample-events.ts`, `app/apps/app-form.tsx`).
- **Files to read / touch:** `prisma/schema.prisma`, `prisma/migrations/*`, `prisma/seed.ts`, `lib/db.ts`, `worker/index.ts` (heartbeat only), `fly.toml`.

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
1. Initialize Prisma and write `prisma/schema.prisma` with all 5 tables, constraints, and indexes.
2. Create and apply the initial migration (`init`).
3. Create singleton client `lib/db.ts`.
4. Write idempotent `prisma/seed.ts` seeding the 3 sources and 2 default built-in target apps.
5. Deploy the bare version: Supabase database (migrated and seeded), web app on Vercel, and a worker on Fly.io that only logs a heartbeat after a successful `SELECT 1`. Ask me before creating accounts or adding a card.

## Verification Plan
- **Automated checks:** Run migration on fresh DB; run `npm run db:seed` twice to prove idempotency; run a quick script proving duplicate `(source_id, external_id)` is rejected by Postgres.
- **Live check:** The Vercel URL loads, and the Fly.io worker still logs heartbeats after 30 minutes with no traffic.
- **Manual checks:** Inspect tables and indexes in Postgres/Prisma Studio.

## Close-Out Report
*(Pending build)*
- **Done:** 
- **Verified:** 
- **Design:** 
- **Manual checks for user:** 
- **CLAUDE.md updates proposed:** 
