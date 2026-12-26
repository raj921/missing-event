# 06 — Built-In Simulator, Live Data Wiring, Outage Reports & Bulk Replay
**Status:** Done and live
**Branch:** plan-06-simulator-and-outages

## Request
Build the built-in mock target apps and signed event simulator, connect the finished screens to live Postgres data, implement single and bulk replay APIs, and power automatic Outage Reports on Home. Add `npm run check:recovery`.

## Goal
Anyone can open the app with zero external servers, switch the Orders App to Fail or Slow, fire 1 or 100 realistic Stripe/Shopify/GitHub events, watch the Secondary App stay healthy while Orders App fails, read the automatic Outage Report on Home, restore Orders App, and recover all missed events in one click.

## Out of Scope
- New screens or redesigns. The screens from Plan 02 keep their layout; only their data changes
- User authentication or external Stripe API reconciliation (documented under "What I'd build next" in `PRODUCT.md`)

## Decisions
- **Decision:** Built-in mock endpoints (`/api/mock-apps/[appId]`) read their live mode (`healthy | fail_500 | slow_timeout`) from the `apps` table so toggling behavior in the UI takes effect immediately for both the web app and the separate worker process. — **Why:** Avoids broken in-memory state between web and worker processes.
- **Decision:** Gentle pacing on bulk replays (if replaying more than 25 deliveries for an app, stagger `next_attempt_at` in small waves) while preserving all historical `attempts` rows. — **Why:** Prevents a 200-event replay from immediately crashing Riya's freshly restarted server again, and keeps the full audit timeline intact.
- **Decision:** An outage ends at the app's first success, not after a quiet gap. — **Why:** Retries can be 10 minutes apart, so a 5-minute gap rule would report one outage as several.
- **Decision:** Only an event that has not failed before can open an outage. — **Why:** After the app is back, a bad order can keep failing for an hour. The order is the problem then, and Home must not say the app is down.
- **Decision:** A try that was already waiting when the app came back counts toward the outage that just ended. — **Why:** A timeout can finish seconds after the first success, and would look like a new outage.
- **Decision:** Reports cover the last 7 days, and send times without a time zone label. — **Why:** The browser knows Riya's time zone and the server does not.
- **Decision:** Times stay blank until the page runs in the browser. — **Why:** The server doesn't know the visitor's time zone, and a wrong time is worse than none.
- **Decision:** The details panel shows only headers the sender set. — **Why:** The site is public, and our host adds internal headers to stored requests.
- **Decision:** A resend goes out 25 at a time, 2 seconds apart for each app. — **Why:** It protects an app that just came back, and 200 events still finish going out in about 15 seconds.
- **Decision:** Block private and internal addresses for every app URL people add. — **Why:** The live app has no login, so a stranger could otherwise make our worker call internal services.

- **Decision:** The screens' words map to the stored status like this. — **Why:** The screens were built first, so the backend has to match them.
  - `dead` -> "Gave up"; `delivered` -> "Delivered"; `pending` or `delivering` after a failed try in the current run -> "Retrying".
  - `pending` or `delivering` before the first try of a run has finished, including right after a resend -> "Sending". This word is new: the screens don't have it yet.
  - Form fields: "Seconds to wait" -> `timeout_ms` (1 to 30 s), "Events at once" -> `max_concurrency` (1 to 20), "If it fails" -> `retry_profile`. The server checks these limits too, not only the form.
- **Decision:** Apps that people add must use `https`. — **Why:** The form already refuses `http`, and event bodies hold customer data.

## Context
- **Skills / Docs:** `CLAUDE.md`, `prompts/02-control-room-ui.md`, `prompts/04-durable-ingest.md`, `prompts/05-delivery-worker.md`.
- **Files to read / touch:** `app/api/mock-apps/[appId]/route.ts`, `app/api/simulate/route.ts`, `app/api/deliveries/replay/route.ts`, `app/api/apps/**`, `app/api/events/**`, `app/api/outages/route.ts`, `lib/outages/compute-reports.ts`, `lib/net/safe-fetch.ts` (from Plan 05), `lib/data/*` (new Postgres queries), and the files that hold sample data now: `lib/sample-events.ts`, `app/page.tsx`, `app/apps/page.tsx`, `app/simulator/page.tsx`, `components/outage-timeline.tsx`.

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
     - Allow only `https`, with no username or password in the URL.
     - Resolve the hostname and refuse loopback, private, link-local, carrier-NAT, multicast and reserved ranges, for IPv4, IPv6 and IPv4-mapped IPv6. If any resolved address is refused, refuse the URL.
     - Check when the app is saved (clear form error) and again on every delivery, connecting to the exact address that was checked so DNS can't change in between.
     - Built-in apps skip the check because their URL is built from `APP_URL` on the server, never from user input. Local proof scripts mark their stub apps as built-in, so there is no setting that turns the check off.
     - The API never lets a caller set `mock_mode` on an app they added.
  6. **Live UI Wiring:** Replace the sample data with real API/Postgres queries; each page reloads its data every 3 s while events are moving, every 15 s when they are not, and not at all while the tab is hidden or offline.
- **Invariants:** Preserves all 8 invariants from `CLAUDE.md`; screens from Plan 02 keep their layout.
- **Failure Modes:**
  - Replaying an already-`delivered` event accidentally -> require explicit confirmation for replaying delivered events, default bulk replay to `dead` only.
  - Self-calling `localhost` vs deployed public URL in Simulator -> resolve base URL cleanly from env (`APP_URL`) or internal handler.
- **Trade-offs:** Adaptive polling (3s when active, 15s when quiet) over SSE/WebSockets -> rock-solid behind every free-tier reverse proxy with zero reconnect bugs.

## Implementation Steps
1. *(Done)* Implement `POST /api/mock-apps/[appId]` and `PATCH /api/apps/[appId]` (toggling `mock_mode` on built-in apps only) and `POST /api/apps` (adding new apps, with the safe URL check).
2. *(Done)* Implement `POST /api/simulate` (single event + 100-event signed burst).
3. *(Done)* Implement `lib/outages/compute-reports.ts` and `POST /api/deliveries/replay`.
4. *(Done)* Replace the sample data with live Postgres queries, connect the actions (toggle app mode, fire events, single/bulk replay, add app), add adaptive polling, then delete the sample data. No made-up number may stay on a screen.
5. *(Done)* Add and run `scripts/check-recovery.ts` (`npm run check:recovery`).
6. *(Done)* Finish what Plans 01 and 02 left: `J`/`K` keys on Events, the "Sending" status, a contrast test for both themes, exact versions for `@ui-sdk/*`, and an Events page check with 150 or more real events.

## Verification Plan
- **Automated checks (`npm run check:recovery`):**
  1. Set Orders App = `fail_500`, Secondary App = `healthy`.
  2. Fire 20 mixed Stripe/Shopify/GitHub events -> verify Secondary App gets 20/20 `delivered`; Orders App exhausts retries to `dead`; Outage Report returns accurate event count, customer count, and failure summary.
  3. Set Orders App = `healthy`, trigger bulk replay -> verify all 20 become `delivered` and each delivery retains both its failed and succeeded `attempts`, and the report counts them as resent, not auto-recovered.
  4. Set Orders App = `fail_500`, fire 5 events, restore it before retries run out -> all 5 count as auto-recovered.
  5. Unit check: failures 10 minutes apart with no success between them -> one outage, not several.
  6. Add apps with `https://127.0.0.1`, `https://10.0.0.1`, `https://[::1]`, a plain `http` address, and a hostname that resolves to a private address -> all rejected with a clear message.
- **Browser / visual checks:** Run the full outage-and-recovery flow and 100-event burst in browser at `1440px` and `390px`.
- **Manual checks:** Verify Outage Report wording feels clear and calming, not robotic.

## Close-Out Report
- **Done:** Demo apps, signed test events, resending, Outage Reports, and real data on all four screens. The sample data is deleted.
- **Changed:** Only an event that has not failed before can open an outage. The screens reload every 3 seconds while events move, not every 2.
- **Verified:**
  - `npm run check:recovery` passed 7 of 7, `check:ingest` 8 of 8 and `check:isolation` 9 of 9, plus typecheck, lint, unit tests and the build.
  - The Events page loads in about half a second with 20,000 events. Its first query failed at that size.
  - Live on 26 December 2026: 100 events saved in 0.4 seconds with Orders App failing. The other app got all 100 in about 9 seconds. Orders App gave up on all 100 after its demo retries, about 70 seconds. One tap on Home at 390 px delivered all 100 in under 10 seconds, and each kept its 5 failed tries.
  - `app/tokens.test.ts` reads the colors from `globals.css` and fails if text drops below 4.5:1 or marks below 3:1, in light or dark. A bad color in either theme made it fail.
- **Not checked yet:** A real phone, and the slow setting on the live site.
- **Design:** What needs Riya comes first on Home, with one button that fixes it.
- **Known limits:** No login, so anyone with the link can resend events or add an app. Two bad orders in a row, with no success between them, still show as a very short outage.
- **Manual checks for user:** Make Orders App slow in Send test events, send 100, and watch Home. Do it once on your phone.
- **CLAUDE.md updates proposed:** None.
