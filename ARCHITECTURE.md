# Architecture

## An event's path

```mermaid
flowchart LR
  S[Stripe, Shopify, GitHub] -->|webhook| I[Site: check signature]
  I -->|one transaction| D[(Postgres: event + one delivery per app)]
  D -->|saved| R[Answer 202]
  D -->|claim with a lease| W[Worker]
  W -->|POST, 5 s limit| A[Orders App]
  W -->|POST, 5 s limit| B[Second app]
  W -->|save the try| D
```

The site answers `202` only after the event and its deliveries are saved. If Postgres is down it answers `500`, so the sender knows to try again. The site runs on Vercel. The worker is a separate process that is always on, because retries can last an hour and a request handler can't.

## Data model

| Table | Holds |
|---|---|
| `sources` | Each sender and its signing secret |
| `events` | The exact body and headers. Unique on sender and the sender's own event ID |
| `apps` | Where to send, the time limit, how many at once, how long to retry |
| `deliveries` | One row per event and app: its status, next try and lease |
| `attempts` | Every try and what came back. Never changed or deleted, even by a resend |

A delivery goes from `pending` to `delivering`, then to `delivered`, back to `pending` for another try, or to `dead` when its tries run out. A new sender doesn't need a new table.

## If the worker crashes in the middle of a delivery

Taking a delivery gives it a lease: a random token and an expiry 25 seconds after the app's time limit. No transaction stays open while we wait for the app. If the worker dies, the lease expires, the next check records the lost try as a crash, and the delivery is tried again. A result is saved only if its token still matches, so a worker that froze and woke up late can't overwrite a newer result.

I tested this by killing a worker with 5 deliveries in progress. None were lost.

## Can an app receive the same event twice?

Yes. If an app accepts an event and our worker dies before saving that, we send it again. Nobody can promise exactly once over a network, so I chose "maybe twice" over "maybe never".

Every request has an `X-Webhook-Event-Id` header that stays the same on every try and resend. The app's developer should save that ID in the same transaction as the work it does, with a unique rule, and answer `200` without doing anything when the ID is already there.

Duplicates from the sender are stopped earlier, by the unique rule on `events`.

## Keeping one slow app from delaying the others

Each app has its own deliveries, its own limit on how many run at once (5 by default) and its own time limit (5 seconds by default). A slow app fills only its own slots. In the live test, Orders App failed all 100 events while the other app received all 100 in about 9 seconds.

Retries wait longer each time, with up to 20% randomness so they don't all return together. A resend goes out 25 at a time, 2 seconds apart, so it doesn't knock over an app that just recovered.

## What breaks first at 100 times the traffic

1. **Delivery speed.** Five at a time gave about 11 events a second to one app. A burst of 10,000 would take about 15 minutes to clear. Nothing is lost, but it arrives late. I would raise the limit per app and run more workers. They already share work safely (`FOR UPDATE SKIP LOCKED`), but the limit is counted inside each worker, so it would have to move into Postgres first.
2. **The Events page and Outage Reports.** The Events page reads every event on each load, and the reports read the last 7 days. I would page by date and save each report when its outage ends.
3. **Postgres.** Every try is several writes, and `attempts` grows fastest. I would split it by month and delete old bodies. After that I would move the waiting deliveries to a real queue and keep Postgres as the record.
