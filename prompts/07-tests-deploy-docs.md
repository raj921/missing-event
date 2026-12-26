# 07 — Tests, Production Deploy, Docs & Submission
**Status:** Approved. Step 1 is done. README, PRODUCT.md, ARCHITECTURE.md and ai/PROMPTS.md are drafted and need Raj's edits
**Branch:** plan-07-tests-deploy-docs

## Request
Write focused automated tests on the highest-risk failure paths, deploy the web app on Vercel, the persistent worker on Render and Postgres on Supabase, verify every reviewer test scenario live in an incognito browser (laptop + phone), write `PRODUCT.md`, `ARCHITECTURE.md`, `README.md`, and `/ai/PROMPTS.md`, prune `CLAUDE.md`, and generate the Paxel report.

## Goal
A live, verified URL that survives every reviewer stress test, paired with crisp one-page engineering docs written in my own words and a complete `/ai` folder.

## Out of Scope
- New features or visual overhauls (only bug fixes and polish discovered during live testing)

## Decisions
- **Decision:** Ship the final version to the Vercel, Supabase and Render projects running since Plan 03. — **Why:** They cost nothing and don't run out of trial credit during the 14-day review. Plan 03 has the limits we checked.
- **Decision:** `npm test` covers what needs no database. The `check:` scripts cover the rest: saving, duplicates, claiming, leases, isolation and resending. — **Why:** Those only mean something against a real Postgres and a real worker, and the scripts already prove them.
- **Decision:** Plan for a deadline of 29 December 2026. — **Why:** The brief first appears in our session on 24 December. If it arrived earlier, the deadline is earlier.

## Context
- **Skills / Docs:** `CLAUDE.md`, all prior `prompts/01`–`06` Close-Out Reports.
- **Files to read / touch:** `tests/*`, `PRODUCT.md`, `ARCHITECTURE.md`, `README.md`, `ai/PROMPTS.md`, `ai/sessions/*`, `ai/paxel-report.pdf`, `CLAUDE.md`.

## Design
- **Principle:** Test the parts that would hurt most if they broke, then prove the live deployed URL under the exact conditions the reviewers will use.
- **Automated Test Coverage (`npm test`):**
  1. Signature verification (valid & invalid Stripe, Shopify, GitHub HMACs).
  2. Inbound deduplication on `(source_id, external_id)` + unknown event type acceptance.
  3. Worker `SKIP LOCKED` claim, both retry schedules (`standard` must outlast a 20-minute outage), expired `locked_until` crash recovery, and rejection of a result with an old `lease_token`.
  4. Per-app isolation (hanging app does not delay healthy app).
  5. Outage Report window grouping, error categorization, and customer counting (including events without customer IDs like GitHub), and auto-recovered vs resent counts.
  6. Bulk replay resetting status while preserving full attempt history.
  7. App URL safety: private, internal and redirecting addresses are refused.
- **Required Deliverables & Docs:**
  - `PRODUCT.md` (~1 page, own words): Riya's real problem & top priority; how existing tools (Svix, Hookdeck, Convoy, raw queues) handle this and what they miss for a 3-person team; why automatic Outage Reports was chosen + rejected alternatives (e.g. Stripe reconciliation, analytics dashboards); design direction + concrete changes made from AI's first draft; what to build next + how to measure success.
  - `ARCHITECTURE.md` (~1 page, own words): End-to-end event path diagram; 5-table data model; mid-delivery crash behavior (`locked_until` lease expiry, `lease_token` check); duplicate delivery (at-least-once + `X-Webhook-Event-Id` idempotency guidance for Riya's app); per-app bulkhead isolation; what breaks first at 100x traffic (Postgres write/polling contention & connections) and concrete scaling path (connection pooler -> partitioned `attempts` -> dedicated queue/broker per tier).
  - `README.md`: Local setup steps, required env vars, known limitations (including the 4.5 MB webhook limit and the free worker host), rough hours spent.
  - `/ai/`: Raw sanitized sessions in `/ai/sessions`, Paxel PDF in `/ai/paxel-report.pdf`, and curated notes in `/ai/PROMPTS.md` (5 required moments + tools/models + 1 Paxel disagreement).
  - Prune `CLAUDE.md` to under 170 lines containing only what is still true.

## Implementation Steps
1. *(Done)* Write and run the automated test suite (`npm test`).
2. Apply any new migration to Supabase, then deploy the final Web App to Vercel and the Delivery Worker to Render. Check the seed data. Check that all three have enough free usage left for the 14 days, and that the worker is awake.
3. Run all 4 reviewer scenarios against the **live URL** in a private/incognito window on laptop and phone.
4. *(Drafted; needs Raj's rewrite)* Draft `PRODUCT.md`, `ARCHITECTURE.md`, `README.md`, and `/ai/PROMPTS.md` (review and rewrite in my own voice).
5. Prune `CLAUDE.md`, export sanitized AI sessions into `/ai/sessions`, run Paxel upload script, and save `/ai/paxel-report.pdf`.
6. Record the 5-minute demo video (send event -> fail -> recover -> explain one proud decision).

## Verification Plan
- **Automated checks:** `npm run typecheck && npm run lint && npm test`
- **Live Incognito URL Checklist (Laptop + 390px Phone):**
  - [x] Fire 100 events in under 10s -> all 100 recorded, 0 lost.
  - [x] Switch Orders App to Fail -> observe retries + automatic Outage Report -> restore Orders App -> 1-click recover all missed events.
  - [x] Send event to Healthy Secondary App + Failing/Slow Orders App -> Secondary App delivers immediately with zero delay.
  - [ ] Navigate entire app without instructions on laptop (including keyboard) and phone. *(26 Dec: passes live at 1440px and 390px; a real phone is still to do.)*
  - [ ] Check GitHub repo, live URL, and `/ai` folder in a private browser window for zero leaked secrets.

## Close-Out Report
*(Pending build)*
- **Done:** 
- **Verified:** 
- **Design:** 
- **Manual checks for user:** 
- **CLAUDE.md updates proposed:** 
