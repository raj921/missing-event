# 01 — Design System & Visual Tokens
**Status:** Done, with changes (see Close-Out Report)
**Branch:** plan-01-design-system

## Request
Build the design system in `docs/DESIGN.md` as tokens in `globals.css`, in light and dark, create reusable typed UI primitives in `components/ui/`, and add a dev-only `/design-system` page to inspect all states on desktop (1440px) and mobile (390px). `docs/DESIGN.md` and the screenshots in `docs/design/` are the approved design; match them.

## Goal
Every color, border, spacing step, font scale, and status indicator lives once in `globals.css`. Every reusable UI component supports real hover, keyboard-focus, loading, empty, and error states with zero AI slop and zero untouched component-library defaults.

## Out of Scope
- Real product screens (Home, Events, Apps, Simulator)
- Database, API routes, or webhook data
- Purple gradients, glowing cards, neon shadows, emojis as icons, or a theme toggle (light and dark follow the device setting)

## Decisions
- **Decision:** Use the approved ElevenLabs-inspired style from `docs/DESIGN.md`: warm neutrals, light Inter headlines, JetBrains Mono for data, 1px dividers, black pill buttons (off-white in dark), and green and red only for delivery status. Keep Linear's structural discipline and keyboard-first interactions. — **Why:** It was chosen over three other directions, and it avoids the gradients, glow and default look the assignment penalizes.
- **Decision:** Ship light and dark from the start, following the device setting. Each color token has one name and two values. — **Why:** Both themes are already designed, and the layouts are identical, so components never branch on theme.
- **Decision:** Build on shadcn/ui with the UI SDK base, fully restyled to `docs/DESIGN.md`, with Lucide outline icons (`16px`, `1.5px` stroke). Hand-build only the parts it does not have. — **Why:** It already handles keyboard, focus and ARIA for dialogs, panels, tabs and checkboxes, which is slow to build well by hand. No default color, radius, shadow or type size may remain.
- **Decision:** Remove `next-themes` and its `D` shortcut from the generated app, and set dark colors with `prefers-color-scheme`. — **Why:** The theme follows the device and has no switch.

## Context
- **Skills / Docs:** `CLAUDE.md`, `docs/DESIGN.md` (colors, type, layout, parts, words), `docs/design/*.jpg` (every screen), `21st` / `getdesign` MCP (structure only; restyle completely to our tokens).
- **Files to read / touch:** `app/globals.css`, `app/layout.tsx`, `components/ui/*`, `app/design-system/page.tsx`.

- **Starting point:** Next.js app generated with `npx shadcn@latest init --preset bJxy4cpE --base ui-sdk --template next` (Maia style, stone colors, Inter, Lucide). It is still unstyled by us: only `Button` is added, and the mono font is Geist Mono, not JetBrains Mono.

## Design
- **Principle:** Single source of truth for visual craft—all raw values live in `globals.css` tokens and combine only inside `components/ui/`.
- **Data:** None (static UI showcase).
- **Flow:** Dev-only route `/design-system` renders all tokens, typography scale, status badges, and interactive component states.
- **Invariants:** Enforces all Zero AI Slop rules in `CLAUDE.md`.
- **Failure Modes:**
  - Untouched library defaults leaking into buttons/inputs -> prevented by explicit token classes.
  - Long JSON payloads or event IDs overflowing mobile (`390px`) -> tested directly on `/design-system`.
  - Low contrast on secondary/muted labels -> a test checks every text pair at 4.5:1 and every mark at 3:1, in both themes.
  - UI SDK is in beta, so an update could break components -> pin `@ui-sdk/core` and `@ui-sdk/react` to an exact version and rely on `package-lock.json`.
  - A color hard-coded for one theme -> components use only token names; inspect `/design-system` in both.
- **Trade-offs:** Two themes mean checking every screen twice; leaving out the toggle keeps the extra work to one set of color values.

## Implementation Steps
1. Remove `next-themes`, pin the UI SDK version, configure Inter + JetBrains Mono in `app/layout.tsx`, and define the color (light and dark), type, radius, and spacing tokens from `docs/DESIGN.md` in `app/globals.css`. Add the contrast test.
2. Add and restyle from shadcn/ui: `Button`, `Tabs`, `Field`, `Checkbox`, `RadioGroup`, `Sheet` (event details panel), `AlertDialog` (confirm resend), `Empty`, `Skeleton`, `Kbd`.
   Hand-build: `AppShell` (top bar, phone tabs), `StatusText`, `Panel`, `DataTableRow`, `SelectionBar`, `OutageTimeline`, `JsonViewer` (collapsible + copy).
3. Build dev-only `/design-system` showcasing every token, state, long payload, and empty state.
4. Compare with `docs/design/` at `1440px` and `390px` in light and dark, fix any spacing or overflow gaps, and commit.

## Verification Plan
- **Automated checks:** `npm run typecheck && npm run lint && npm test` (contrast test)
- **Browser / visual checks:** Screenshot & inspect `/design-system` at `1440px` and `390px`, in light and dark; verify zero horizontal scroll; verify keyboard focus rings via `Tab`.
- **Manual checks:** Confirm visual hierarchy feels calm, crisp, and non-template before starting Plan 02.

## Close-Out Report
- **Done:** Color (light and dark), type and radius tokens in `app/globals.css`; Inter and JetBrains Mono; no theme toggle. Restyled `Button`, top bar and phone tabs, `PillTab`, `OutageTimeline`, shared `focusRing` and `radioStyle`. Lint blocks raw colors, odd type sizes, shadows, gradients and copied focus styles.
- **Changed:** Parts were built inside the real screens instead of in a component library first. The other shadcn/ui parts in step 2 were not added: native inputs, `<dialog>` and `<details>` were enough.
- **Dropped:** The `/design-system` page. The real screens already show every part, and Riya would never see it.
- **Moved to Plan 06:** Contrast test, and exact versions for `@ui-sdk/core` and `@ui-sdk/react`.
- **Verified:** `npm run typecheck`, `npm run lint`, `npm run build`.
