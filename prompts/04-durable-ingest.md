# 04 — Durable Webhook Ingestion & Signature Verification
**Status:** Review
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
1. Implement pure signature verification helpers (`lib/ingest/verify-signature.ts`) plus signing helper for tests/simulator.
2. Implement metadata extraction helpers (`lib/ingest/extract-event.ts`).
3. Build `app/api/ingest/[sourceSlug]/route.ts` with atomic event + fan-out delivery transaction.
4. Add `scripts/check-ingest.ts` (`npm run check:ingest`) and run it against the local server.
5. Deploy, then run the same check against the live URL. For that one command, set `APP_URL` to the Vercel address and `DATABASE_URL` to Supabase's session pooler. The script removes its own test events. Also send one 4 MB event, which must be saved, and one 5 MB event, which Vercel should refuse with `413`.

## Verification Plan
- **Automated checks (`npm run check:ingest`):**
  1. Tampered signature -> `401`, 0 rows saved.
  2. Unknown event type (`stripe.experimental_v99`) -> `202`, raw body stored verbatim.
  3. Duplicate `external_id` -> second call returns `200 duplicate`, 1 event row total, no duplicate deliveries.
  4. **100 signed events fired concurrently within 10s** -> asserts all 100 events and `100 * active_apps` deliveries exist in Postgres.
- **Manual checks:** Verify response latency stays fast under the 100-event burst.

## Close-Out Report
*(Pending build)*
- **Done:** 
- **Verified:** 
- **Design:** 
- **Manual checks for user:** 
- **CLAUDE.md updates proposed:** 
