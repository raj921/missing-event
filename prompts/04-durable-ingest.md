# 04 — Durable Webhook Ingestion & Signature Verification
**Status:** Done, with changes (see Close-Out Report)
**Branch:** plan-04-durable-ingest

## Request
Build `POST /api/ingest/[sourceSlug]` to verify Stripe, Shopify, and GitHub signatures on raw bytes, extract event metadata, and persist the event plus per-app deliveries atomically before responding. Add `npm run check:ingest` to prove 100 events in under 10s with zero loss.

## Goal
Every accepted webhook is durably committed to Postgres alongside one `pending` delivery per active app BEFORE HTTP `202` is returned. Invalid signatures fail fast (`401`), duplicates return `200` safely, and unknown event types are never dropped.

## Out of Scope
- Any screen work. The Events page keeps its sample data until Plan 06
- Outbound HTTP delivery or retry logic inside the ingest route (never block ingest on downstream apps)

## Decisions
- **Decision:** Keep ingestion strictly to signature verification + 1 short Postgres transaction, returning HTTP `202 Accepted`. — **Why:** Maximizes ingestion availability and guarantees bursts of 100+ events never time out waiting on Riya's apps.
- **Decision:** Extract `customer_ref` best-effort (Stripe `data.object.customer` / `receipt_email`, Shopify `customer.email` / `customer.id`, null for GitHub) without ever failing ingestion if absent. — **Why:** Powers accurate affected-customer counts in Outage Reports while staying resilient to schema changes.

## Context
- **Skills / Docs:** `CLAUDE.md`, `prompts/03-database.md`.
- **Files to read / touch:** `lib/ingest/verify-signature.ts`, `lib/ingest/extract-event.ts`, `app/api/ingest/[sourceSlug]/route.ts`, `scripts/check-ingest.ts`, `package.json`.

## Design
- **Principle:** Save before ACK—if Postgres didn't commit it, never tell the sender we got it.
- **Data:** Writes to `events` and `deliveries` inside one transaction.
- **Flow:**
  1. Read raw body bytes (`await request.text()`) before any JSON parsing.
  2. Look up `sources` by `sourceSlug` (`404` if unknown source).
  3. Verify HMAC signature with `crypto.timingSafeEqual`:
     - **Stripe:** `Stripe-Signature` (`t=...,v1=...` over `${t}.${rawBody}`)
     - **Shopify:** `X-Shopify-Hmac-Sha256` (base64 HMAC-SHA256 over `rawBody`)
     - **GitHub:** `X-Hub-Signature-256` (`sha256=...` hex HMAC-SHA256 over `rawBody`)
     - Return `401` on missing/invalid signature.
  4. Extract `external_id` and `type`:
     - Stripe: `body.id` & `body.type`
     - Shopify: `X-Shopify-Webhook-Id` & `X-Shopify-Topic`
     - GitHub: `X-GitHub-Delivery` & `X-GitHub-Event`
     - Fallback: accept unknown `type` (`"unknown"` if missing) and generate UUID only if header/body ID is absent.
  5. **Single Short DB Transaction:**
     - Insert into `events` with `ON CONFLICT (source_id, external_id) DO NOTHING RETURNING id`.
     - If no row returned (duplicate), commit and return `200 { status: "duplicate" }`.
     - Query active `apps` (`is_active = true`) and bulk-insert one `deliveries` row per active app (`status = 'pending'`, `next_attempt_at = now()`).
  6. Commit TX -> return `202 { status: "accepted", eventId, deliveriesCreated }`.
- **Invariants:** Enforces #1 (Save Before ACK), #2 (Inbound Idempotency), #7 (Accept Unknown Event Types).
- **Failure Modes:**
  - Postgres unavailable -> TX throws -> route returns `500` so sender retries later.
  - Malformed non-JSON payload with valid signature -> still saved as `raw_body` with `type = "raw/unparsed"` so nothing is lost.
  - 100 concurrent arrivals -> short TX keeps connections free and finishes well under 10s.
- **Trade-offs:** Direct Postgres commit instead of an in-memory queue -> survives server restarts/crashes immediately after HTTP 202.

## Implementation Steps
1. *(Done)* Implement pure signature verification helpers (`lib/ingest/verify-signature.ts`) plus signing helper for tests/simulator.
2. *(Done)* Implement metadata extraction helpers (`lib/ingest/extract-event.ts`).
3. *(Done)* Build `app/api/ingest/[sourceSlug]/route.ts` with atomic event + fan-out delivery transaction.
4. *(Done)* Add `scripts/check-ingest.ts` (`npm run check:ingest`) and run it against the local server.
5. *(Done)* Deploy, then run the same check against the live URL. For that one command, set `APP_URL` to the Vercel address and `DATABASE_URL` to Supabase's session pooler. The script removes its own test events. Also send one 4 MB event, which must be saved, and one 5 MB event, which Vercel should refuse with `413`.

## Verification Plan
- **Automated checks (`npm run check:ingest`):**
  1. Tampered signature -> `401`, 0 rows saved.
  2. Unknown event type (`stripe.experimental_v99`) -> `202`, raw body stored verbatim.
  3. Duplicate `external_id` -> second call returns `200 duplicate`, 1 event row total, no duplicate deliveries.
  4. **100 signed events fired concurrently within 10s** -> asserts all 100 events and `100 * active_apps` deliveries exist in Postgres.
- **Manual checks:** Verify response latency stays fast under the 100-event burst.

## Close-Out Report
- **Done:** `POST /api/ingest/[sourceSlug]` checks the Stripe, Shopify or GitHub signature, then saves the event and one delivery per active app before it answers. `npm run check:ingest` proves it, and removes only its own test events.
- **Changed:**
  - The event and its deliveries are saved by one SQL statement, so they are saved together or not at all.
  - A Shopify event without its webhook ID gets a new ID. The order's ID is not used, because every event about that order shares it.
  - NUL characters are removed from the ID, type and customer, because Postgres text cannot hold them.
  - If the database stops responding, the sender gets an error after about 5 seconds and can retry.
- **Verified:**
  - The 8 checks in `check:ingest` passed on every live run: a tampered event, an unknown type, 20 copies at once, two Shopify events about one order, blank GitHub IDs, NUL characters, 100 events at once, and a frozen database.
  - The live site saved 100 events sent at once in 0.4 to 2.1 seconds. The target was 10.
  - The live site saved a 4 MB event in full and refused a 5 MB one with `413`.
- **Known limits:**
  - Vercel refuses webhooks over 4.5 MB before our code runs, so those are not saved.
  - We do not check how old a Stripe signature is. A resent copy of a saved event is still ignored as a duplicate.
- **Design:** Save first, then answer. A `202` always means the event is in Postgres.
- **Manual checks for user:** None until Plan 06, when saved events appear on the Events page.
- **CLAUDE.md updates proposed:** Rerun `check:ingest` against the live site after any change to the ingest route, the database client or the hosting.
