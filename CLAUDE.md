# CLAUDE.md — Missing Events (Webhook Control Room)

## Product
A durable webhook relay and recovery control room for Riya (a 3-person e-commerce engineering team).
Receives HTTP webhooks from Stripe, Shopify, and GitHub -> verifies & persists durably before ACKing -> fans out independently to Riya's apps -> retries automatically -> surfaces automatic Outage Reports and 1-click single or bulk replay.
This file holds decisions that are STILL true (keep under 170 lines). Feature history lives in `prompts/README.md` and `prompts/NN-*.md`.

## Commands
- Dev web app: `npm run dev`
- Background worker: `npm run worker`
- Typecheck & lint: `npm run typecheck && npm run lint`
- Tests: `npm test`
- DB migrate & seed: `npx prisma migrate dev` / `npm run db:seed`
- Proof scripts (added per plan):
  - `npm run check:ingest` (Plan 04: signature checks, dedup, 100 events in under 10s, 0 lost)
  - `npm run check:isolation` (Plan 05: slow/failing app never delays healthy app + crash lease recovery)
  - `npm run check:recovery` (Plan 06: outage -> auto-report -> restore -> bulk replay preserves attempt history)

## Docs First
Never write code from stale memory. Read `package.json` versions first, then check local package docs or installed skills (`21st`, `getdesign`, `prisma`) before planning or coding.

## Who Owns What (Ask Before Moving Responsibility)
- **Web App (Next.js App Router, TypeScript, Tailwind CSS):** Control room UI, inbound HTTP ingestion boundary, replay API, built-in event simulator, and mock target apps.
- **Database (Postgres):** Single source of truth for `sources`, `events`, `apps`, `deliveries`, `attempts`, and worker leases.
- **Delivery Worker (Separate persistent Node process):** Claims due deliveries, sends outbound HTTP requests, runs exponential backoff, records attempts. Never run long retry loops inside serverless request handlers.

## Frontend & Design Principles (Linear Craft, Zero AI Slop)
Read `docs/DESIGN.md` (if present) and `globals.css` before any UI work. Every color, radius, border, and type size must come from theme tokens in `globals.css`.
- **DO:**
  - Follow Linear's structural discipline: 1px hairline borders, crisp surface hierarchy (max 3 neutral levels), tight typography (Inter/Geist for UI + JetBrains Mono with `tabular-nums` for IDs, HTTP codes, latencies, timestamps, and JSON).
  - Put what needs Riya's attention FIRST on Home (active/recent Outage Report + dead deliveries needing action).
  - Use plain, specific copy in errors, outage summaries, and empty states ("38 connection refused, 5 timed out").
  - Handle messy real data cleanly: long nested JSON payloads, 150+ event rows, empty states, loading skeletons, 390px mobile screens, and keyboard shortcuts (`J`/`K`, `Enter`, `Esc`, `/`).
- **DO NOT:**
  - NEVER use purple gradients, glowing cards, neon shadows, or emojis as icons (use Lucide outline icons, 16px, 1.5px stroke).
  - NEVER ship untouched default Shadcn or component-library themes.
  - NEVER write vague marketing copy ("Supercharge your workflow").
  - NEVER add fake analytics charts, vanity KPI boxes, or non-functional buttons.

## System Design Invariants (Never Break)
1. **Save Before ACK:** Persist `events` + initial per-app `deliveries` in ONE Postgres transaction before returning HTTP `202`. If Postgres fails, return `500` so the sender retries.
2. **Inbound Idempotency:** Enforce `UNIQUE(source_id, external_id)`. Duplicate arrivals return `200` without duplicating events or deliveries.
3. **Outbound Idempotency:** Always send `X-Webhook-Event-Id: <event.id>` and `X-Webhook-Delivery-Id: <delivery.id>` on every attempt so downstream apps can deduplicate safely.
4. **No Transaction Across Network Calls:** Claim due deliveries in a short TX (`FOR UPDATE SKIP LOCKED` + `locked_until` lease) -> commit -> perform HTTP `fetch` outside TX -> record `attempts` + update `deliveries` in a second short TX.
5. **Per-App Bulkhead Isolation:** Enforce strict per-request timeout (5s default) and per-app concurrency limits so one slow or failing app NEVER delays another app.
6. **Crash-Safe Forward States:** Deliveries transition `pending -> delivering -> delivered | pending (retry) | dead`. Expired `locked_until` leases are safely reclaimed if a worker crashes mid-flight. Never delete or overwrite prior `attempts` rows on retry or replay.
7. **Accept Unknown Event Types:** Never reject an unrecognized webhook event type. Store raw headers (`JSONB`) and exact `raw_body` (`TEXT`) verbatim.
8. **Strict Scope (10–12h Budget):** Do NOT build auth/login walls, billing, teams/roles, or a marketing site. Prefer clean functional TypeScript modules over heavy OOP/DI boilerplate.

## How We Build Features (Mandatory Loop)
1. **Understand:** Read `CLAUDE.md`, relevant files, and the active `prompts/NN-*.md` plan.
2. **Ask:** If anything is ambiguous, ask 1–2 concise multiple-choice questions with a recommended option first.
3. **Plan:** Update `prompts/NN-*.md` (Decisions, Design, Failure Modes, Trade-offs, Implementation Steps). Write ZERO app code until I approve.
4. **Build & Verify:** Implement in small atomic commits on a feature branch. Run typecheck, lint, proof scripts, and verify UI at desktop (`1440px`) and mobile (`390px`).
5. **Close Out:** Mark plan `Done`, append the Close-Out Report inside the plan file, update `prompts/README.md`, and propose only lasting gotchas for `CLAUDE.md`.

## Reporting Format (After Every Plan)
- **Done:** What shipped and files changed.
- **Verified:** Exact commands, proof scripts, and 1440px/390px checks passed.
- **Design:** System/UI principle applied and invariants enforced.
- **Manual checks for me:** What I should test in the browser myself.
- **CLAUDE.md updates proposed:** Only lasting rules or gotchas.
