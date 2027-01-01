# Missing Events

Missing Events sits between the services that send webhooks (Stripe, Shopify, GitHub) and the apps that need them. It saves every event before it answers the sender, delivers a copy to each app, and keeps trying when an app is down. When an app has an outage, Home says what was missed and resends it with one button.

Live: https://missing-event.vercel.app (no login needed)

- [PRODUCT.md](PRODUCT.md): who it is for and why it works this way
- [ARCHITECTURE.md](ARCHITECTURE.md): how an event travels, and what happens when something breaks
- [prompts/](prompts/README.md): the plan for each part, with what changed while building it

## Try it

1. Open **Send test events** and set Orders App to fail.
2. Send 100 events. The other app still gets all of them.
3. Open **Home**. After about a minute of retries it says 100 events need you.
4. Set Orders App back to working, then press **Resend 100 events** on Home.
5. Open any event in **Events** to see every try and what the app answered.

## Run it locally

You need Node 24 and PostgreSQL 15 or newer.

```bash
createdb missing_event
cp .env.example .env
npm install
npx prisma db migrate
npm run db:seed
npm run dev
```

In a second terminal, start the worker. Nothing is delivered without it.

```bash
npm run worker
```

Then open http://localhost:3000.

### Environment variables

| Name | Needed | What it is |
|---|---|---|
| `DATABASE_URL` | Always | Postgres address |
| `DATABASE_CA_CERT` | Hosted database | Its CA certificate, so the connection is encrypted and checked |
| `APP_URL` | When seeding a live site | The site's address. The demo apps live there |
| `STRIPE_WEBHOOK_SECRET`, `SHOPIFY_WEBHOOK_SECRET`, `GITHUB_WEBHOOK_SECRET` | When seeding a live site | Used to check that an event really came from the sender. Local seeding has defaults |
| `PORT` | Set by Render | Turns on the worker's health page |

### Checks

| Command | What it proves |
|---|---|
| `npm test` | Signatures, retry timing, outage rules, blocked addresses, wording and color contrast |
| `npm run check:ingest` | 100 events at once are all saved, duplicates are saved once, bad signatures are refused |
| `npm run check:isolation` | A slow or failing app never holds up another, and a killed worker loses nothing |
| `npm run check:recovery` | An outage is reported correctly, and a resend recovers every event and keeps its history |
| `npm run test:e2e` | The same outage as a person sees it, in a real browser |

`check:ingest` needs the site running. `check:recovery` needs the site and the worker. `check:isolation` starts its own workers, so stop yours first. `check:isolation` and `check:recovery` refuse to run on anything but a local database.

`test:e2e` uses [e2e](https://e2e.com) and needs no model or API key. It builds the site, makes its own local database called `missing_event_e2e`, and starts the site on port 3100 with the real worker. It takes about two minutes, because one test waits out the real retries. It checks that:

- the other app still gets every event while one is down
- Home says how many events need you once the tries run out
- one button resends all 100
- a short outage heals without anyone pressing Resend
- a resent event keeps its earlier tries

The tests are in [tests/outage.e2e.ts](tests/outage.e2e.ts). If one fails, `.e2e/results/` has a trace of each step and `.e2e/logs/` has what the site and the worker printed.

## Hosting

The site runs on Vercel, Postgres on Supabase and the worker on Render, all in Singapore and all on free plans. Pushing `main` deploys the site and the worker. Migrations are run by hand first.

## Known problems

- There is no login. Anyone with the link can read events, resend them and add an app. Use made-up data only.
- When something needs Riya, Home shows it. There is no email or Slack message yet.
- Webhooks over 4.5 MB are refused by Vercel before our code runs. GitHub can send up to 25 MB.
- A webhook body must be UTF-8 text, which is what Stripe, Shopify and GitHub send. One with other bytes is refused.
- The worker runs on a free host that sleeps when nobody calls it, so a timer calls it every 10 minutes. If that timer stops, deliveries wait until the worker wakes. Saved events are not affected.
- The Events page reads the whole event history on each load. It takes about half a second with 20,000 events and needs paging by date past about 50,000.
- An app can be added and edited, but not paused or removed.
- The demo apps retry for about a minute so an outage is quick to see. Apps you add retry for about an hour by default.

## Assumptions

- Riya points each service's webhook at this app, in place of her own server.
- "Your apps" means anything with an https address that accepts a POST.

## Time spent

About 9.4 hours. Paxel's report says 21 hours because I took breaks and left sessions open.
