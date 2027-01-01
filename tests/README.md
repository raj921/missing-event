# Testing an outage in Missing Events with e2e

[Missing Events](https://missing-event.vercel.app) is a webhook relay built with Next.js and Postgres. It saves every event from Stripe, Shopify and GitHub, delivers a copy to each app, and keeps trying when an app is down.

These tests take one app down and bring it back, in Chromium. They run against the production build, a real Postgres database and the real delivery worker. The events are signed samples, and the two apps that receive them are demo apps built into the site.

## What they check

| Test                                        | What must be true                                               |
| ------------------------------------------- | --------------------------------------------------------------- |
| The other app still gets every event        | 100 events reach the healthy app while Orders App answers 503   |
| Home says how many events need you          | After the real retries run out, Home says "100 events need you" |
| One button resends every event that gave up | One press delivers all 100                                      |
| A short outage heals on its own             | Everything is delivered without anyone pressing Resend          |
| A resent event keeps its earlier tries      | The five failed tries stay in the history under the new one     |

## Run them

You need Node 24 and PostgreSQL 15 or newer running on port 5432, with its `createdb` and `dropdb` commands on your path.

```bash
git clone https://github.com/raj921/missing-event.git
cd missing-event
git checkout e2e-tests
npm install
npm run test:e2e
```

There is no model or API key to set up. The run takes about two minutes, because one test waits out the real retries.

Each run drops and recreates a local database called `missing_event_e2e`. Your other databases are not touched.

## How it works

- [`stack.ts`](stack.ts) is an e2e service. It creates the database, runs the migrations and the seed, and starts the worker. The tests also use it to break and fix Orders App.
- [`outage.e2e.ts`](outage.e2e.ts) has the five tests. They use locators only.
- Two tests skip the waits between tries by making the next try due now. The worker still makes every try itself.
- The tests run one at a time, because they all read the same Home page.
