// Proves an outage from start to finish: fail, report, recover, resend.
// Needs the site running on the local database. It starts its own worker,
// deletes only the events it sent, and puts the demo apps back as they were.
import "dotenv/config";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";

import type { OutageReport } from "../lib/outages/compute-reports.ts";
import { createPool } from "../src/prisma/db.ts";

const databaseUrl = process.env.DATABASE_URL;
assert(databaseUrl, "Set DATABASE_URL in .env first.");
const siteUrl = process.env.APP_URL ?? "http://localhost:3000";
for (const url of [databaseUrl, siteUrl]) {
  assert(
    ["localhost", "127.0.0.1"].includes(new URL(url).hostname),
    "This check breaks the demo apps on purpose, so it only runs locally."
  );
}

const pool = createPool(databaseUrl);
const eventIds: string[] = [];
let failures = 0;

async function query<Row>(sql: string, values: unknown[] = []) {
  return (await pool.query(sql, values)).rows as Row[];
}

async function api<Body>(method: string, path: string, body?: unknown) {
  const response = await fetch(`${siteUrl}/api${path}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Body };
}

async function setMode(appId: number, mock_mode: string) {
  assert.equal((await api("PATCH", `/apps/${appId}`, { mock_mode })).status, 200);
}

const mixedTypes = [
  ["stripe", "payment_intent.succeeded"],
  ["shopify", "orders/paid"],
  ["github", "push"],
  ["stripe", "charge.refunded"],
];

/** Sends sample events one of each kind in turn, and returns their ids. */
async function sendMixed(count: number) {
  const ids = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const [source, type] = mixedTypes[i % mixedTypes.length];
      const sent = await api<{ eventIds: string[] }>("POST", "/simulate", { source, type });
      assert.equal(sent.status, 202);
      return sent.body.eventIds[0];
    })
  );
  eventIds.push(...ids);
  return ids;
}

function deliveriesOf(events: string[], appId: number) {
  return query<{ id: string; status: string; results: (string | null)[]; triggers: string[]; attempts: string[] }>(
    `select d.id, d.status,
       array_agg(t.error_type order by t.id) as results,
       array_agg(t.trigger order by t.id) as triggers,
       array_agg(t.id order by t.id) as attempts
     from deliveries d left join attempts t on t.delivery_id = d.id
     where d.event_id = any($1::bigint[]) and d.app_id = $2 group by d.id order by d.id`,
    [events, appId]
  );
}

/** Waits until every delivery has a status. `hurry` stands in for waiting out the retries. */
async function untilAll(events: string[], appId: number, status: string, hurry = false) {
  const start = performance.now();
  for (;;) {
    const deliveries = await deliveriesOf(events, appId);
    const done = deliveries.filter((d) => d.status === status).length;
    if (done === events.length) return deliveries;
    assert(performance.now() - start < 30_000, `${done} of ${events.length} became ${status}`);
    if (hurry) {
      await query(
        "update deliveries set next_attempt_at = now() where event_id = any($1::bigint[]) and app_id = $2 and status = 'pending'",
        [events, appId]
      );
    }
    await sleep(100);
  }
}

async function check(name: string, body: () => Promise<string | void>) {
  try {
    const detail = await body();
    console.log(`PASS  ${name}${detail ? ` (${detail})` : ""}`);
  } catch (error) {
    failures++;
    console.log(`FAIL  ${name}\n      ${error instanceof Error ? error.message : error}`);
  }
}

const demoApps = await query<{ id: number; mock_mode: string }>(
  "select id, mock_mode from apps where mock_mode is not null order by id limit 2"
);
assert.equal(demoApps.length, 2, "Run npm run db:seed first.");
const [orders, analytics] = demoApps.map((app) => app.id);
const [{ count }] = await query<{ count: number }>(
  "select count(*)::int as count from deliveries where status in ('pending', 'delivering')"
);
assert.equal(count, 0, "The local database has unfinished deliveries. A worker would send them.");

const startedAt = Date.now();
const worker = spawn(process.execPath, ["worker/index.ts"], {
  env: { ...process.env, PORT: "" },
  stdio: ["ignore", "ignore", "inherit"],
});

/** This run's reports for Orders App, newest first. */
async function reports() {
  const { status, body } = await api<OutageReport[]>("GET", "/outages");
  assert.equal(status, 200);
  assert(!body.some((r) => r.appId === analytics && Date.parse(r.startedAt) >= startedAt));
  return body.filter((r) => r.appId === orders && Date.parse(r.startedAt) >= startedAt);
}

try {
  await setMode(orders, "fail_500");
  await setMode(analytics, "healthy");
  let events: string[] = [];
  let failedAttempts: string[][] = [];

  await check("a failing app gives up while the other gets all 20", async () => {
    events = await sendMixed(20);
    await untilAll(events, analytics, "delivered");
    const dead = await untilAll(events, orders, "dead", true);
    for (const { results } of dead) assert.deepEqual(results, Array(5).fill("http_5xx"));
    failedAttempts = dead.map((d) => d.attempts);
  });

  await check("the Outage Report is right while the app is down", async () => {
    const [report, ...others] = await reports();
    assert.equal(others.length, 0);
    const [{ customers }] = await query<{ customers: number }>(
      "select count(distinct customer_ref)::int as customers from events where id = any($1::bigint[])",
      [events]
    );
    const { endedAt, needsAttentionIds, timeline, ...rest } = report;
    assert.equal(endedAt, null);
    assert.equal(needsAttentionIds.length, 20);
    assert.deepEqual([timeline.arrived.length, timeline.delivered.length, timeline.gaveUp.length], [20, 0, 20]);
    assert.deepEqual(
      { ...rest, startedAt: undefined },
      {
        appId: orders,
        appName: rest.appName,
        startedAt: undefined,
        events: 20,
        paymentsAndOrders: 15,
        customers,
        eventsWithoutCustomer: 5,
        reasons: "20 answered with a server error",
        autoRecovered: 0,
        resent: 0,
        retrying: 0,
        needsAttention: 20,
      }
    );
    return `${customers} customers, 5 events without one`;
  });

  await check("one resend recovers all 20 and keeps every earlier try", async () => {
    await setMode(orders, "healthy");
    // Two clicks at once must not send anything twice.
    const clicks = await Promise.all(
      [1, 2].map(() => api<{ resent: string[] }>("POST", "/deliveries/replay", { appId: orders, status: "dead" }))
    );
    assert.equal(clicks[0].body.resent.length + clicks[1].body.resent.length, 20);
    const delivered = await untilAll(events, orders, "delivered");
    delivered.forEach((delivery, i) => {
      assert.deepEqual(delivery.attempts.slice(0, 5), failedAttempts[i]);
      assert.deepEqual(delivery.results.slice(5), [null]);
      assert.deepEqual(delivery.triggers.slice(5), ["replay"]);
    });
    const [report] = await reports();
    assert(report.endedAt);
    assert.deepEqual([report.resent, report.autoRecovered, report.needsAttention], [20, 0, 0]);
  });

  await check("a short outage heals on its own and counts as recovered", async () => {
    await setMode(orders, "fail_500");
    const short = await sendMixed(5);
    while ((await deliveriesOf(short, orders)).some((d) => d.results[0] === null)) await sleep(50);
    await setMode(orders, "healthy");
    await untilAll(short, orders, "delivered");
    const all = await reports();
    assert.equal(all.length, 2);
    assert.deepEqual([all[0].events, all[0].autoRecovered, all[0].resent], [5, 5, 0]);
  });

  await check("resending is safe: one, many, delivered and bad requests", async () => {
    const [one, two] = await deliveriesOf(events, analytics);
    type Replay = { resent: string[]; skipped: string[] };
    const send = (body: unknown) => api<Replay>("POST", "/deliveries/replay", body);
    // Already delivered, so nothing happens without a clear yes.
    assert.deepEqual((await send({ deliveryId: one.id })).body, { resent: [], skipped: [one.id] });
    assert.deepEqual((await send({ deliveryIds: [one.id, Number(two.id), one.id], includeDelivered: true })).body.resent.sort(), [one.id, two.id].sort());
    await untilAll(events, analytics, "delivered");
    assert.deepEqual((await deliveriesOf(events, analytics))[0].triggers, ["auto", "replay"]);
    assert.deepEqual((await send({ deliveryId: "999999999999" })).body, { resent: [], skipped: ["999999999999"] });
    for (const body of [
      null, {}, { deliveryId: "1; drop table events" }, { deliveryId: 0 }, { deliveryId: 1.5 },
      { deliveryIds: [] }, { deliveryIds: [one.id, null] }, { deliveryIds: Array(1_001).fill(1) },
      { appId: orders }, { appId: orders, status: "delivered" }, { appId: "1", status: "dead" }, { appId: 1e12, status: "dead" },
    ]) {
      assert.equal((await send(body)).status, 400, JSON.stringify(body)?.slice(0, 80));
    }
  });

  await check("a big resend goes out in waves of 25", async () => {
    const { body } = await api<{ eventIds: string[] }>("POST", "/simulate", { source: "stripe", type: "charge.refunded", count: 100 });
    eventIds.push(...body.eventIds);
    await untilAll(body.eventIds, orders, "delivered");
    await query("update deliveries set status = 'dead' where event_id = any($1::bigint[]) and app_id = $2", [body.eventIds, orders]);
    const sent = await api<{ resent: string[] }>("POST", "/deliveries/replay", { appId: orders, status: "dead" });
    assert.equal(sent.body.resent.length, 100);
    await untilAll(body.eventIds, orders, "delivered");
    const [{ seconds }] = await query<{ seconds: number }>(
      `select extract(epoch from max(t.started_at) - min(t.started_at))::float8 as seconds from attempts t
       join deliveries d on d.id = t.delivery_id where d.event_id = any($1::bigint[]) and t.trigger = 'replay'`,
      [body.eventIds]
    );
    // The last wave is due 6 s after the click, and the first can start up to 1 s after it.
    assert(seconds >= 5 && seconds < 10, `took ${seconds} s`);
    return `100 over ${seconds.toFixed(1)} s`;
  });

  await check("unsafe app addresses are refused with a clear message", async () => {
    for (const [url, message] of [
      ["https://127.0.0.1/", /private network/],
      ["https://10.0.0.1/", /private network/],
      ["https://[::1]/", /private network/],
      ["http://example.com/", /isn’t secure/],
      // A public name that points at a private address.
      ["https://localhost./", /private network/],
    ] as const) {
      const { status, body } = await api<{ error: string }>("POST", "/apps", { name: "check", url });
      assert.equal(status, 400, url);
      assert.match(body.error, message, url);
    }
  });
} finally {
  // First, so it can't add tries while they are being deleted.
  worker.kill("SIGTERM");
  if (worker.exitCode === null) await once(worker, "exit");
  for (const app of demoApps) {
    await query("update apps set mock_mode = $2 where id = $1", [app.id, app.mock_mode]);
  }
  await query(
    "delete from attempts where delivery_id in (select id from deliveries where event_id = any($1::bigint[]))",
    [eventIds]
  );
  await query("delete from deliveries where event_id = any($1::bigint[])", [eventIds]);
  const { rowCount } = await pool.query("delete from events where id = any($1::bigint[])", [eventIds]);
  console.log(`Removed ${rowCount} test events.`);
  await pool.end();
}

if (failures) {
  console.log(`${failures} checks failed.`);
  process.exitCode = 1;
}
