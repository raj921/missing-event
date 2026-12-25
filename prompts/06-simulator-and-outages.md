# 06 — Built-In Simulator, Live Data Wiring, Outage Reports & Bulk Replay
**Status:** Review
**Branch:** plan-06-simulator-and-outages

## Request
Build the built-in mock target apps and signed event simulator, swap `lib/data/` from mock data to live Postgres queries, implement single and bulk replay APIs, and power automatic Outage Reports on Home. Add `npm run check:recovery`.

## Goal
Anyone can open the app with zero external servers, switch the Orders App to Fail or Slow, fire 1 or 100 realistic Stripe/Shopify/GitHub events, watch the Secondary App stay healthy while Orders App fails, read the automatic Outage Report on Home, restore Orders App, and recover all missed events in one click.

## Out of Scope
- User authentication or external Stripe API reconciliation (documented under "What I'd build next" in `PRODUCT.md`)

## Decisions
- **Decision:** Built-in mock endpoints (`/api/mock-apps/[appId]`) read their live mode (`healthy | fail_500 | slow_timeout`) from the `apps` table so toggling behavior in the UI takes effect immediately for both the web app and the separate worker process. — **Why:** Avoids broken in-memory state between web and worker processes.
- **Decision:** Gentle pacing on bulk replays (if replaying more than 25 deliveries for an app, stagger `next_attempt_at` in small waves) while preserving all historical `attempts` rows. — **Why:** Prevents a 200-event replay from immediately crashing Riya's freshly restarted server again, and keeps the full audit timeline intact.
- **Decision:** An outage ends at the app's first success, not after a quiet gap. — **Why:** Retries can be 10 minutes apart, so a 5-minute gap rule would report one outage as several.
- **Decision:** Block private and internal addresses for every app URL people add. — **Why:** The live app has no login, so a stranger could otherwise make our worker call internal services.

## Context
- **Skills / Docs:** `CLAUDE.md`, `prompts/02-control-room-ui.md`, `prompts/04-durable-ingest.md`, `prompts/05-delivery-worker.md`.
- **Files to read / touch:** `app/api/mock-apps/[appId]/route.ts`, `app/api/simulate/route.ts`, `app/api/deliveries/replay/route.ts`, `app/api/apps/**`, `app/api/events/**`, `app/api/outages/route.ts`, `lib/outages/compute-reports.ts`, `lib/net/safe-fetch.ts` (from Plan 05), `lib/data/*` (swap mocks -> Postgres).

## Design
- **Principle:** Turn raw delivery failures into one calm, actionable Outage Report—and make every failure mode effortlessly demonstrable.
- **Data:** Reads/writes all 5 tables; no new tables needed.
- **Flow:**
  1. **Built-In Mock Target Apps (`POST /api/mock-apps/[appId]`):**
     - `healthy`: returns `200 { ok: true, eventId }` immediately.
     - `fail_500`: returns `503 { error: "Orders DB connection refused" }`.
     - `slow_timeout`: waits 8s (exceeding the 5s worker timeout) then returns `504`.
  2. **Simulator (`POST /api/simulate`):**
     - Generates realistic signed payloads for Stripe (`payment_intent.succeeded`, `payment_intent.payment_failed`, `charge.refunded`), Shopify (`orders/paid`, `orders/create`, `orders/updated`), and GitHub (`push`, `release`, `deployment_status`).
     - Posts them through the REAL `POST /api/ingest/[sourceSlug]` endpoint (validating the full production path). Supports `count: 1` or `count: 100` (burst).
  3. **Automatic Outage Report Engine (`lib/outages/compute-reports.ts`):**
     - Per app, orders attempts by finish time. An Outage Window opens at the first of 2 or more failed attempts in a row and closes at the app's next success. A lone failure between successes is not an outage; it only appears under needs-attention if it ends `dead`. `worker_crash` attempts are ignored, because they are our fault and not the app's:
       - Window label: `"First failure HH:MM, working again HH:MM"` (or `"Ongoing since HH:MM"`).
       - Impact: total affected events, payment/order event count, distinct identifiable `customer_ref` count (clearly noting only events with customer fields are counted).
       - Plain-English failure breakdown: groups `error_type` (e.g., `"38 connection refused, 5 timed out"`).
       - Current status: `autoRecoveredCount` (delivered by an attempt with `trigger = 'auto'`), `resentCount` (delivered with `trigger = 'replay'`), `retryingCount` (`pending` or `delivering`), and `needsAttentionCount` (`dead`). The four add up to the total affected events. Plus one-click `[Resend N events]` action.
  4. **Replay API (`POST /api/deliveries/replay`):**
     - Accepts single `deliveryId`, an array of `deliveryIds`, or `{ appId, status: "dead" }` for bulk replay.
     - Only touches `dead` deliveries, plus `delivered` ones the user explicitly confirmed. `pending` and `delivering` are skipped and reported back as skipped.
     - Updates `status = 'pending'`, `trigger = 'replay'`, `attempt_count = 0`, `next_attempt_at = now() + gentleStagger`, `locked_until = null`, `lease_token = null`. Prior `attempts` rows remain untouched.
  5. **Safe App URLs (`lib/net/safe-fetch.ts`):**
     - Allow only `http` and `https`, with no username or password in the URL.
     - Resolve the hostname and refuse loopback, private, link-local, carrier-NAT, multicast and reserved ranges, for IPv4, IPv6 and IPv4-mapped IPv6. If any resolved address is refused, refuse the URL.
     - Check when the app is saved (clear form error) and again on every delivery, connecting to the exact address that was checked so DNS can't change in between.
     - Built-in apps skip the check because their URL is built from `APP_URL` on the server, never from user input. `ALLOW_PRIVATE_TARGETS=true` turns the check off for local proof scripts only; the worker refuses to start with it in production.
     - The API never lets a caller set `mock_mode` on an app they added.
  6. **Live UI Wiring:** Swap `lib/data/` to real API/Postgres queries; poll every 2s while any delivery is `pending` or `delivering`, and pause/slow when everything is settled.
- **Invariants:** Preserves all 8 invariants from `CLAUDE.md`; UI contracts from Plan 02 remain intact.
- **Failure Modes:**
  - Replaying an already-`delivered` event accidentally -> require explicit confirmation for replaying delivered events, default bulk replay to `dead` only.
  - Self-calling `localhost` vs deployed public URL in Simulator -> resolve base URL cleanly from env (`APP_URL`) or internal handler.
- **Trade-offs:** Adaptive polling (2s when active, idle when quiet) over SSE/WebSockets -> rock-solid behind every free-tier reverse proxy with zero reconnect bugs.

## Implementation Steps
1. Implement `POST /api/mock-apps/[appId]` and `PATCH /api/apps/[appId]` (toggling `mock_mode` on built-in apps only) and `POST /api/apps` (adding new apps, with the safe URL check).
2. Implement `POST /api/simulate` (single event + 100-event signed burst).
3. Implement `lib/outages/compute-reports.ts` and `POST /api/deliveries/replay`.
4. Swap `lib/data/` from mocks to live Postgres queries and wire interactive actions (toggle app mode, fire events, single/bulk replay, add app) + adaptive polling.
5. Add and run `scripts/check-recovery.ts` (`npm run check:recovery`).

## Verification Plan
- **Automated checks (`npm run check:recovery`):**
  1. Set Orders App = `fail_500`, Secondary App = `healthy`.
  2. Fire 20 mixed Stripe/Shopify/GitHub events -> verify Secondary App gets 20/20 `delivered`; Orders App exhausts retries to `dead`; Outage Report returns accurate event count, customer count, and failure summary.
  3. Set Orders App = `healthy`, trigger bulk replay -> verify all 20 become `delivered` and each delivery retains both its failed and succeeded `attempts`, and the report counts them as resent, not auto-recovered.
  4. Set Orders App = `fail_500`, fire 5 events, restore it before retries run out -> all 5 count as auto-recovered.
  5. Unit check: failures 10 minutes apart with no success between them -> one outage, not several.
  6. Add apps with `http://127.0.0.1`, `http://10.0.0.1`, `http://[::1]` and a hostname that resolves to a private address -> all rejected with a clear message.
- **Browser / visual checks:** Run the full outage-and-recovery flow and 100-event burst in browser at `1440px` and `390px`.
- **Manual checks:** Verify Outage Report wording feels clear and calming, not robotic.

## Close-Out Report
*(Pending build)*
- **Done:** 
- **Verified:** 
- **Design:** 
- **Manual checks for user:** 
- **CLAUDE.md updates proposed:** 
