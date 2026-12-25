# Feature Plans Index

| # | Plan | Scope | Status |
|---|---|---|---|
| 01 | [01-design-system.md](./01-design-system.md) | Light and dark tokens from `docs/DESIGN.md`, shared parts, design lint rules | Done, with changes |
| 02 | [02-control-room-ui.md](./02-control-room-ui.md) | All screens on sample data, desktop and phone | Done, with changes |
| 03 | [03-database.md](./03-database.md) | Postgres 5-table schema, constraints, indexes & seed | Review |
| 04 | [04-durable-ingest.md](./04-durable-ingest.md) | `POST /api/ingest/:source`, HMAC verify, Save-Before-ACK | Review |
| 05 | [05-delivery-worker.md](./05-delivery-worker.md) | Isolated worker, `SKIP LOCKED` leases, backoff & timeouts | Review |
| 06 | [06-simulator-and-outages.md](./06-simulator-and-outages.md) | Mock target apps, simulator, live Postgres wiring, Outage Reports & bulk replay | Review |
| 07 | [07-tests-deploy-docs.md](./07-tests-deploy-docs.md) | Automated tests, live deploy, `PRODUCT.md`, `ARCHITECTURE.md`, `/ai` & Paxel | Review |

## Where we are (25 December 2026)

The screens came first and are finished on sample data. The backend is next, in order: 03, 04, 05, 06, then 07. "Review" means the plan still needs approval before any code.

**Do now**
- Build one plan at a time, and prove it with its check script before starting the next.
- Keep it live from Plan 03 on, and deploy again at the end of each plan.

**Don't do now**
- No new screens, redesigns or animations. Only fix screen bugs.
- Don't connect the screens to real data before Plan 06.
- No login, billing, teams or marketing site.
