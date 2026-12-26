// Proves the ingest route against a running app that uses the same DATABASE_URL.
// It deletes only the events it sent.
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { connect, createServer, type AddressInfo, type Socket } from "node:net";

import { signPayload } from "../lib/ingest/verify-signature.ts";
import { createDb, createPool } from "../src/prisma/db.ts";

type SourceSlug = Parameters<typeof signPayload>[0];

const databaseUrl = process.env.DATABASE_URL;
assert(databaseUrl, "Set DATABASE_URL in .env first.");
const appUrl = process.env.APP_URL ?? "http://localhost:3000";
const run = `check_${randomUUID().slice(0, 8)}`;
const pool = createPool(databaseUrl);
const savedIds: string[] = [];
let failures = 0;

const { rows: sources } = await pool.query<{ slug: string; signing_secret: string }>(
  "select slug, signing_secret from sources"
);
const secrets = new Map(sources.map((s) => [s.slug, s.signing_secret]));

async function send(
  slug: SourceSlug,
  payload: unknown,
  headers: Record<string, string> = {},
  signedPayload = payload
) {
  const secret = secrets.get(slug);
  assert(secret, `No "${slug}" source. Run npm run db:seed first.`);
  const response = await fetch(`${appUrl}/api/ingest/${slug}`, {
    method: "POST",
    body: JSON.stringify(payload),
    headers: {
      ...signPayload(slug, JSON.stringify(signedPayload), secret),
      ...headers,
    },
    signal: AbortSignal.timeout(30_000),
  });
  const body = await response.json();
  if (body.eventId) savedIds.push(body.eventId);
  return { status: response.status, eventId: body.eventId as string };
}

async function savedEvent(id: string) {
  const { rows } = await pool.query(
    `select type, customer_ref, raw_body,
       (select count(*)::int from deliveries where event_id = e.id) as deliveries
     from events e where id = $1`,
    [id]
  );
  assert(rows[0], "The app saved to a different database than DATABASE_URL.");
  return rows[0];
}

async function countEvents(externalIdPrefix: string) {
  const { rows } = await pool.query(
    `select count(distinct e.id)::int as events, count(d.id)::int as deliveries
     from events e left join deliveries d on d.event_id = e.id
     where starts_with(e.external_id, $1)`,
    [externalIdPrefix]
  );
  return rows[0];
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

try {
  const { rows } = await pool.query(
    "select count(*)::int as count from apps where is_active"
  );
  const activeApps: number = rows[0].count;
  assert(activeApps > 0, "No active apps. Run npm run db:seed first.");

  await check("a tampered event gets 401 and is not saved", async () => {
    const id = `${run}_tampered`;
    const sent = await send("stripe", { id, amount: 999 }, {}, { id, amount: 1 });
    assert.equal(sent.status, 401);
    assert.equal((await countEvents(id)).events, 0);
  });

  await check("an unknown event type is saved word for word", async () => {
    const payload = { id: `${run}_unknown`, type: "stripe.experimental_v99", note: "₹ 😀" };
    const sent = await send("stripe", payload);
    assert.equal(sent.status, 202);
    const saved = await savedEvent(sent.eventId);
    assert.equal(saved.raw_body, JSON.stringify(payload));
    assert.equal(saved.type, "stripe.experimental_v99");
    assert.equal(saved.deliveries, activeApps);
  });

  await check("20 copies at once save one event", async () => {
    const id = `${run}_copy`;
    const sent = await Promise.all(
      Array.from({ length: 20 }, () => send("stripe", { id, type: "charge.succeeded" }))
    );
    assert.equal(sent.filter((s) => s.status === 202).length, 1);
    assert.equal(sent.filter((s) => s.status === 200).length, 19);
    assert.deepEqual(await countEvents(id), { events: 1, deliveries: activeApps });
  });

  await check("two Shopify events about one order are both saved", async () => {
    const idHeaders: Record<string, string>[] = [{}, { "x-shopify-webhook-id": "" }];
    for (const headers of idHeaders) {
      for (const topic of ["orders/create", "orders/updated"]) {
        const sent = await send("shopify", { id: run }, { ...headers, "x-shopify-topic": topic });
        assert.equal(sent.status, 202, `${topic} got ${sent.status}`);
        assert.equal((await savedEvent(sent.eventId)).type, topic);
      }
    }
  });

  await check("GitHub events with a blank delivery id are both saved", async () => {
    for (let i = 0; i < 2; i++) {
      const sent = await send("github", { run }, { "x-github-delivery": "", "x-github-event": "push" });
      assert.equal(sent.status, 202);
    }
  });

  await check("NUL characters don't stop an event being saved", async () => {
    const payload = {
      id: `${run}_nul`,
      type: "charge\0.failed",
      data: { object: { customer: "cus\0_1" } },
    };
    const sent = await send("stripe", payload);
    assert.equal(sent.status, 202);
    const saved = await savedEvent(sent.eventId);
    assert.equal(saved.type, "charge.failed");
    assert.equal(saved.customer_ref, "cus_1");
    assert.equal(saved.raw_body, JSON.stringify(payload));
  });

  await check("100 events at once are all saved within 10 s", async () => {
    const start = performance.now();
    const sent = await Promise.all(
      Array.from({ length: 100 }, (_, i) =>
        send("stripe", { id: `${run}_burst_${i}`, type: "charge.succeeded" })
      )
    );
    const ms = Math.round(performance.now() - start);
    assert.equal(sent.filter((s) => s.status === 202).length, 100);
    assert.deepEqual(await countEvents(`${run}_burst_`), {
      events: 100,
      deliveries: 100 * activeApps,
    });
    assert(ms < 10_000, `took ${ms} ms`);
    return `${ms} ms`;
  });

  await check("a frozen database fails fast, then recovers", async () => {
    const target = new URL(databaseUrl);
    const real = { host: target.hostname, port: Number(target.port || 5432) };
    const sockets = new Set<Socket>();
    let frozen = false;
    const proxy = createServer((client) => {
      const server = connect(real);
      for (const [from, to] of [[client, server], [server, client]]) {
        sockets.add(from);
        from.on("data", (data) => {
          if (!frozen) to.write(data);
        });
        from.on("error", () => to.destroy());
        from.on("close", () => to.destroy());
      }
    });
    await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
    target.hostname = "127.0.0.1";
    target.port = String((proxy.address() as AddressInfo).port);
    const db = createDb(target.href, real.host);
    const query = () => db.orm.public.Source.where({ slug: "stripe" }).first();
    try {
      assert(await query());
      frozen = true;
      const start = performance.now();
      const outcome = await Promise.race([
        query().then(() => "answered", () => "failed"),
        new Promise((resolve) => setTimeout(resolve, 12_000, "still waiting")),
      ]);
      const ms = Math.round(performance.now() - start);
      assert.equal(outcome, "failed", `after ${ms} ms: ${outcome}`);
      frozen = false;
      const recovering = performance.now();
      while (!(await query().catch(() => null))) {
        assert(performance.now() - recovering < 15_000, "did not recover in 15 s");
      }
      return `failed after ${ms} ms, back ${Math.round(performance.now() - recovering)} ms after the thaw`;
    } finally {
      for (const socket of sockets) socket.destroy();
      proxy.close();
      await db.close();
    }
  });
} finally {
  // Holds the deliveries first, so a running worker can't save a try halfway through.
  const client = await pool.connect();
  await client.query("begin");
  await client.query("select 1 from deliveries where event_id = any($1::bigint[]) for update", [savedIds]);
  await client.query(
    "delete from attempts where delivery_id in (select id from deliveries where event_id = any($1::bigint[]))",
    [savedIds]
  );
  await client.query("delete from deliveries where event_id = any($1::bigint[])", [savedIds]);
  const { rowCount } = await client.query("delete from events where id = any($1::bigint[])", [savedIds]);
  await client.query("commit");
  client.release();
  console.log(`Removed ${rowCount} test events.`);
  await pool.end();
}

if (failures) {
  console.log(`${failures} checks failed.`);
  process.exitCode = 1;
}
