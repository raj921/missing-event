# 02 — Control Room UI & Data Contracts
**Status:** Done, with changes (see Close-Out Report)
**Branch:** plan-02-control-room-ui

## Request
Define typed TypeScript domain contracts and a mock data layer (`lib/types/domain.ts`, `lib/data/`), then build the four control room screens (Home, Events, Apps, Simulator) using only our Plan 01 components.

## Goal
Riya can open the app without instructions on a laptop or phone, immediately read the latest Outage Report on Home, inspect any event's raw headers/payload and attempt timeline, view per-app health, and preview the Simulator controls—while keeping all UI decoupled from Postgres via clean contracts.

## Out of Scope
- Real Postgres queries, live HTTP delivery, or worker processes
- Fake analytics charts ("events per day" graphs), vanity KPI counters, or non-functional buttons

## Decisions
- **Decision:** Slide-over event inspector drawer on `/events` instead of navigating to a new page. — **Why:** Preserves filter state and scroll position while Riya triages multiple failed events quickly.
- **Decision:** Include a realistic 150-event mock dataset plus an empty-state scenario and an active Outage Report ("Orders app down 20m · First failure 02:10, working again 02:30 · 43 events, 12 payments / 11 customers · 38 connection refused, 5 timed out · 41 auto-recovered, 2 need you"). — **Why:** Proves the layout handles messy, real-world volume and empty states before backend wiring. The 2 that need Riya kept returning errors after the app came back, until their hour of retries ran out (Plan 05).

## Context
- **Skills / Docs:** `CLAUDE.md`, `prompts/01-design-system.md`.
- **Files to read / touch:** `lib/types/domain.ts`, `lib/data/*`, `app/page.tsx`, `app/events/page.tsx`, `app/apps/page.tsx`, `app/simulator/page.tsx`, `components/control-room/*`.

## Design
- **Principle:** Contracts before implementation—screens depend solely on typed `lib/data/` interfaces so Plan 06 swaps mock data for Postgres with zero UI rewrites.
- **Data:** Domain types for `Source`, `WebhookEvent`, `AppEndpoint`, `Delivery`, `DeliveryAttempt`, `OutageReport`, `SimulatorConfig`.
- **Flow:**
  1. **Home (`/`):** Highest priority first—system status bar + automatic **Outage Report** card (timeline strip, plain-English failure breakdown, affected customer count with explicit caveat, `[Resend N events]` CTA) -> per-app health rows -> deliveries needing attention.
  2. **Events (`/events`):** Filter by status (`all | delivered | pending | dead`), source (`stripe | shopify | github`), app, and search (event ID, type, customer). Multi-select checkboxes + sticky bulk replay bar. Clicking a row opens the Slide-Over Inspector (raw headers, formatted JSON body, per-app delivery tabs, attempt-by-attempt log with timestamp, HTTP status, latency, and response body).
  3. **Apps (`/apps`):** Receiving endpoints list (Orders App, Secondary App) showing URL, health badge, active isolation status, timeout/concurrency config, retry schedule ("Retries for about 1 hour" or "Demo: retries for about 1 minute"), and Add/Edit app modal.
  4. **Simulator (`/simulator`):** Fire 1 sample event (Stripe/Shopify/GitHub) or a **100-event burst**, plus per-app behavior controls (`Healthy 200`, `Fail 503`, `Slow / Timeout 8s`).
- **Invariants:** Visual hierarchy puts urgent problems first; keyboard navigation (`J`/`K` move row, `Enter` inspect, `Esc` close, `/` search) works cleanly; no dead controls.
- **Failure Modes:**
  - Laggy DOM with 150+ events -> paginate or keep row markup lean.
  - Truncated error details hiding root cause -> expandable response body in attempt timeline.
  - Cramped tables on `390px` phone -> collapse table rows into clean stacked operational cards and open inspector full-screen.
- **Trade-offs:** Keeping Home focused on Outage Reports and needing-attention deliveries instead of multi-chart dashboards -> directly answers Riya's morning questions and avoids fake-chart penalties.

## Implementation Steps
1. Create `lib/types/domain.ts` and `lib/data/` mock repository with 150 realistic Stripe/Shopify/GitHub events, an outage scenario, and an empty state.
2. Build Home (`/`) featuring the Outage Report card, app health strip, and needing-attention list.
3. Build Events (`/events`) with filters, search, multi-select bulk replay bar, keyboard shortcuts, and Slide-Over Event Inspector.
4. Build Apps (`/apps`) and Simulator (`/simulator`) screens.
5. Verify all 4 screens on `1440px` and `390px` (including empty state and 150-event scroll).

## Verification Plan
- **Automated checks:** `npm run typecheck && npm run lint`
- **Browser / visual checks:** Test `/`, `/events`, `/apps`, `/simulator` at `1440px` and `390px`; verify `J`/`K`/`Enter`/`Esc`/`/` keyboard controls; verify long JSON payloads and empty state.
- **Manual checks:** Walk through the UI without reading labels to confirm a reviewer immediately knows how to inspect and recover an outage.

## Close-Out Report
- **Done:** Home, Events, event details, resend question, Apps, Add/Edit app and Send test events, on desktop and phone, in light and dark. Also the empty, loading and nothing-wrong states. All on sample data.
- **Changed:** Built screens first, straight from the design, so the data the backend must return is known before writing it. Sample data sits in `lib/sample-events.ts`, `app/page.tsx`, `app/apps/page.tsx`, `app/simulator/page.tsx` and `components/outage-timeline.tsx`. There is no `lib/types/domain.ts` or `lib/data/`; Plan 06 adds the real queries.
- **Moved to Plan 06:** `J`/`K` keys, and the 150-event check (the sample has 8 events).
- **Verified:** `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. 11 screens and states at 7 widths from 320 to 1024 px: no sideways scroll, and touch targets of at least 44 px on phones. Resend flow at 390 px. Not tested on a real phone.
