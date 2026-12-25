# 05 — Isolated Delivery Worker & Retry Engine
**Status:** Review
**Branch:** plan-05-delivery-worker

## Request
Build a persistent background delivery worker (`npm run worker`) that claims due deliveries using `FOR UPDATE SKIP LOCKED` + lease timeouts, isolates slow/failing apps with per-app bulkheads and 5s timeouts, retries automatically with exponential backoff, and marks exhausted deliveries `dead`. Add `npm run check:isolation`.

## Goal
Short outages heal automatically with zero human intervention; a failing or hanging app never slows down a healthy app; and if the worker crashes mid-delivery, expired leases recover automatically without losing events.

## Out of Scope
- Connecting the resend buttons and Outage Report to real data (Plan 06), or any new screen work

## Decisions
- **Decision:** Run the delivery worker as a dedicated persistent Node process (`scripts/worker.ts` / `worker/index.ts`) rather than inside web request handlers or daily crons. — **Why:** Eliminates serverless execution timeouts and gives sub-second delivery latency plus reliable short-outage recovery.
- **Decision:** Two retry schedules, chosen per app by `apps.retry_profile`, both with ±20% jitter. — **Why:** Riya's server was down for 20 minutes, so real apps must keep retrying well past that. Reviewers still need to see an event go `dead` without waiting an hour.
  - `standard` (default for every app Riya adds): `5s, 15s, 30s, 1m, 2m, 5m`, then `10m` five times. 12 attempts over about 59 minutes. After a 20-minute outage, everything recovers within about 12 minutes of the app coming back.
  - `demo` (the default for the two built-in apps; the Add app form also offers it, labeled "Demo"): `2s, 5s, 15s, 30s`. 5 attempts over about a minute.
- **Decision:** Count an attempt when it is claimed, not when it finishes. — **Why:** A delivery that crashes the worker still uses up its attempts and ends `dead`, instead of retrying forever.
- **Decision:** Only the current lease holder can save a result, checked with `lease_token`. — **Why:** A worker that stalls past its lease must not overwrite the result of the worker that took over.
- **Decision:** Check for work once a second with one small query, and run the full steps below only when something is due. — **Why:** Supabase and Render each include 5 GB of traffic a month. By estimate, the full steps twice a second would use 3 to 5 GB in 14 days, against under 1 GB for the small query.
- **Decision:** On Render the worker also serves the health page from Plan 03. — **Why:** Free Render services must accept web traffic, and that page is what keeps it awake.

## Context
- **Skills / Docs:** `CLAUDE.md`, `prompts/03-database.md`.
- **Files to read / touch:** `worker/index.ts`, `worker/claim.ts`, `worker/deliver.ts`, `worker/backoff.ts`, `lib/net/safe-fetch.ts`, `scripts/check-isolation.ts`, `package.json`.

## Design
- **Principle:** Never hold a database transaction across a network call, and isolate every target app behind its own concurrency bulkhead and timeout.
- **Data:** Reads/updates `deliveries`; appends immutable rows to `attempts`.
- **Flow (Per Tick, once a second, only when a delivery is due or a lease has expired):**
  1. **Reclaim Crashed Leases (Short TX):** For any delivery where `status = 'delivering' AND locked_until < now()` (selected with `FOR UPDATE SKIP LOCKED`), insert an `attempts` row with `error_type = 'worker_crash'` and clear the lease. The attempt was already counted at claim, so set `pending` with the next backoff, or `dead` if the schedule is used up.
  2. **Per-App Bulkhead Claim (Short TX per active app):**
     - Check how many deliveries are currently in-flight for `app_id` (`inFlightByApp.get(app.id)`).
     - `slots = app.max_concurrency - currentInFlight`. If `slots <= 0`, skip this app (never starve other apps!).
     - Run `SELECT id FROM deliveries WHERE app_id = $1 AND status = 'pending' AND next_attempt_at <= now() ORDER BY next_attempt_at ASC LIMIT $2 FOR UPDATE SKIP LOCKED`.
     - Update claimed rows: `status = 'delivering'`, `attempt_count = attempt_count + 1`, `lease_token = <new UUID>`, `locked_until = now() + app.timeout_ms + 25 seconds` (30s at the default timeout, and always longer than the request can run). Commit TX immediately. `attemptNumber` below is the new `attempt_count`.
  3. **Outbound HTTP Delivery (Outside TX, Concurrent Per App):**
     - `safeFetch(app.url, { redirect: 'manual', method: 'POST', signal: AbortSignal.timeout(app.timeout_ms), headers: { 'Content-Type': 'application/json', 'X-Webhook-Event-Id': event.id, 'X-Webhook-Delivery-Id': delivery.id, 'X-Webhook-Source': source.slug, 'X-Webhook-Type': event.type, 'X-Webhook-Attempt': String(attemptNumber) }, body: event.raw_body })`.
     - `safeFetch` refuses private and internal addresses (rules in Plan 06) and records `blocked_address`. A redirect counts as a failure and is never followed.
     - Capture `duration_ms`, `status_code`, classified `error_type` (`timeout`, `connection_refused`, `http_5xx`, `http_4xx`, `network_error`), and `response_body` truncated to 4KB.
  4. **Record Result (Short TX):**
     - Update `deliveries` first, with `WHERE id = $1 AND status = 'delivering' AND lease_token = $2`. If no row matches, the lease was lost: roll back, log it, and save nothing.
     - Insert row into `attempts`, copying `trigger` from the delivery. Every outcome below also clears `lease_token`.
     - `2xx`: set `status = 'delivered'`, `locked_until = null`, `last_error = null`.
     - Failure & the app's schedule has another wait: set `status = 'pending'`, `next_attempt_at = now() + backoffWithJitter(app.retry_profile, attemptNumber)`, `locked_until = null`, `last_error = errorMessage`.
     - Failure & schedule used up: set `status = 'dead'`, `locked_until = null`, `last_error = errorMessage`.
- **Invariants:** Enforces #3 (Outbound Idempotency headers), #4 (No TX Across Network Calls), #5 (Per-App Bulkhead Isolation), #6 (Crash-Safe States).
- **Failure Modes:**
  - Target app hangs indefinitely -> `AbortSignal.timeout(5000)` aborts cleanly and logs `timeout`.
  - Target app sends a 50MB response body -> stream reader caps reading at 4KB to prevent worker OOM.
  - Worker process crashes mid-POST -> `locked_until` expires -> next worker tick records `worker_crash` and retries (at-least-once delivery).
  - Worker stalls past its lease, then finishes -> its `lease_token` no longer matches, so its result is dropped.
  - One delivery crashes the worker every time -> each claim counts, so it ends `dead` and shows up for Riya.
  - Two workers running at once -> `FOR UPDATE SKIP LOCKED` prevents them from claiming the same delivery. This happens on every Render restart or deploy: on 26 December 2026 the old and new workers overlapped for about 10 seconds.
  - During that overlap, each worker counts only its own in-flight requests, so an app can briefly get up to twice its `max_concurrency`. Accepted: it lasts seconds and no delivery is sent twice because of it.
- **Trade-offs:** Postgres `SKIP LOCKED` per-app polling instead of Kafka/RabbitMQ -> zero extra broker to manage on free tiers while still supporting multiple horizontal workers and strict per-app isolation.

## Implementation Steps
1. Write pure backoff (both schedules) + error classification helpers (`worker/backoff.ts`).
2. Implement lease reclamation and per-app `FOR UPDATE SKIP LOCKED` claim query (`worker/claim.ts`).
3. Implement `lib/net/safe-fetch.ts`, then the bounded-response HTTP sender + result writer (`worker/deliver.ts`).
4. Wire main worker loop with graceful `SIGINT`/`SIGTERM` shutdown (`worker/index.ts`).
5. Write and run `scripts/check-isolation.ts` (`npm run check:isolation`).
6. Deploy the worker to Render in place of the heartbeat, and check that one live event is delivered. Measure an hour of idle traffic, and check that a month of it fits in the 5 GB limits.

## Verification Plan
- **Automated checks (`npm run check:isolation`):**
  1. Spin up local healthy stub (200 in 10ms) and slow/failing stub (hangs 8s / returns 503).
  2. Ingest 20 events -> assert all 20 deliver to Healthy App in under 2s while Slow/Failing App times out and retries independently.
  3. Insert a simulated crashed delivery (`status = 'delivering'`, `locked_until = now() - interval '1 minute'`) -> assert worker records `worker_crash`, then reclaims and delivers it automatically.
  4. Save a result with an old `lease_token` -> assert the delivery and `attempts` are unchanged.
  5. Expire the lease on a delivery that is on its last attempt -> assert it becomes `dead`.
  6. Sum the `standard` waits at -20% jitter -> assert they still cover more than 20 minutes.
  7. Point an app at `http://169.254.169.254` -> assert `blocked_address` and no request sent.
  8. Run two workers on the same 100 deliveries, and stop one with `SIGTERM` partway -> assert the healthy app gets each delivery exactly once, and nothing is left in `delivering`.
- **Manual checks:** Kill worker with `Ctrl+C` mid-batch, restart it, and verify zero events are stuck forever.

## Close-Out Report
*(Pending build)*
- **Done:** 
- **Verified:** 
- **Design:** 
- **Manual checks for user:** 
- **CLAUDE.md updates proposed:** 
