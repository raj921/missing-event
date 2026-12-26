// Proves the delivery worker against the local database and stub apps.
// It starts its own workers, and deletes only the rows it made.
import "dotenv/config";
import assert from "node:assert/strict";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

import { createDb, createPool } from "../src/prisma/db.ts";
import { saveResult } from "../worker/deliver.ts";

const databaseUrl = process.env.DATABASE_URL;
assert(databaseUrl, "Set DATABASE_URL in .env first.");
assert(
  ["localhost", "127.0.0.1"].includes(new URL(databaseUrl).hostname),
  "This check starts workers, so it only runs on a local database."
);

const run = `iso_${randomUUID().slice(0, 8)}`;
const pool = createPool(databaseUrl);
const db = createDb(databaseUrl);
const workers = new Set<ChildProcess>();
const appIds: number[] = [];
let failures = 0;

// The stub apps. The path picks how each one behaves.
interface Received {
  path: string;
  headers: IncomingHttpHeaders;
  body: string;
  at: number;
}
const received: Received[] = [];
const open = new Map<string, number>();
const mostOpen = new Map<string, number>();
const stub = createServer(async (request, response) => {
  const path = request.url!;
  open.set(path, (open.get(path) ?? 0) + 1);
  mostOpen.set(path, Math.max(mostOpen.get(path) ?? 0, open.get(path)!));
  response.on("close", () => open.set(path, open.get(path)! - 1));

  let body = "";
  for await (const chunk of request) body += chunk;
  received.push({ path, headers: request.headers, body, at: performance.now() });

  if (path === "/slow") await sleep(8_000);
  if (path === "/steady" || path === "/crash") await sleep(100);
  if (path === "/fail") return response.writeHead(503).end("Orders DB down");
  if (path === "/redirect") return response.writeHead(302, { location: "/healthy" }).end();
  if (path === "/nul") return response.end('a\0b {"text":"\\u0000"}');
  if (path === "/hangup") return request.socket.destroy();
  if (path === "/endless") {
    const timer = setInterval(() => response.write("x".repeat(64_000)), 1);
    response.on("close", () => clearInterval(timer));
    return;
  }
  response.end("ok");
});
stub.listen(0, "127.0.0.1");
await once(stub, "listening");
const stubUrl = `http://127.0.0.1:${(stub.address() as AddressInfo).port}`;

async function createApp(name: string, url = `${stubUrl}/${name}`, builtIn = true) {
  const { rows } = await pool.query(
    `insert into apps (name, url, is_active, timeout_ms, max_concurrency, retry_profile, mock_mode)
     values ($1, $2, true, 5000, 5, 'demo', $3) returning id`,
    [`${run} ${name}`, url, builtIn ? "healthy" : null]
  );
  appIds.push(rows[0].id);
  return rows[0].id as number;
}

/** Saves events the way the ingest route does, but only for the given apps. */
async function queue(name: string, count: number, apps: number[], type = "charge.succeeded", headers = {}) {
  await pool.query(
    `with new_events as (
       insert into events (source_id, external_id, type, headers, raw_body)
       select (select id from sources where slug = 'stripe'), $1 || n, $2, $5, '{"n":' || n || '}'
       from generate_series(1, $3) n returning id
     )
     insert into deliveries (event_id, app_id)
     select e.id, a from new_events e, unnest($4::int[]) a`,
    [`${run}_${name}_`, type, count, apps, JSON.stringify(headers)]
  );
}

/** Queues one delivery that looks like a worker died while holding it. */
async function queueCrashed(app: number, attemptCount: number, lease = "- interval '1 minute'") {
  await queue(`crashed_${randomUUID()}`, 1, [app]);
  const { rows } = await pool.query(
    `update deliveries set status = 'delivering', attempt_count = $2, lease_token = gen_random_uuid(),
       locked_until = now() ${lease}
     where id = (select max(id) from deliveries where app_id = $1) returning id, lease_token`,
    [app, attemptCount]
  );
  return rows[0] as { id: string; lease_token: string };
}

async function statuses(app: number) {
  const { rows } = await pool.query<{ status: string; count: number }>(
    "select status, count(*)::int from deliveries where app_id = $1 group by status",
    [app]
  );
  return Object.fromEntries(rows.map((row) => [row.status, row.count]));
}

async function attempts(app: number) {
  const { rows } = await pool.query(
    `select t.* from attempts t join deliveries d on d.id = t.delivery_id
     where d.app_id = $1 order by t.id`,
    [app]
  );
  return rows;
}

async function until(what: string, ms: number, done: () => unknown) {
  const start = performance.now();
  while (!(await done())) {
    assert(performance.now() - start < ms, `not within ${ms} ms: ${what}`);
    await sleep(50);
  }
  return Math.round(performance.now() - start);
}

async function startWorker() {
  const child = spawn(process.execPath, ["worker/index.ts"], {
    env: { ...process.env, PORT: "" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  workers.add(child);
  child.on("exit", () => workers.delete(child));
  await once(child.stdout, "data");
  child.stdout.resume();
  return child;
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
    "select count(*)::int as count from deliveries where status in ('pending', 'delivering')"
  );
  assert.equal(rows[0].count, 0, "The local database has unfinished deliveries. A worker would send them.");

  let worker = await startWorker();

  // These use separate apps, so they can share the worker and run together.
  await Promise.all([
    check("a healthy app isn't held up by a slow and a failing one", async () => {
      const healthy = await createApp("healthy");
      const slow = await createApp("slow");
      const fail = await createApp("fail");
      await queue("mixed", 20, [healthy, slow, fail], "charge.₹\nsucceeded");
      const ms = await until("20 deliveries to the healthy app", 2_000, async () =>
        (await statuses(healthy)).delivered === 20
      );
      assert.equal((await statuses(slow)).delivered, undefined);

      const { headers, body } = received.find((r) => r.path === "/healthy")!;
      for (const name of ["event-id", "delivery-id"]) assert.match(String(headers[`x-webhook-${name}`]), /^\d+$/);
      assert.equal(headers["x-webhook-source"], "stripe");
      assert.equal(headers["x-webhook-type"], "charge.??succeeded");
      assert.equal(headers["x-webhook-attempt"], "1");
      assert.equal(headers["content-type"], "application/json");
      assert.match(body, /^\{"n":\d+\}$/);

      await until("a second try to the failing app", 6_000, async () =>
        (await attempts(fail)).some((a) => a.attempt_number === 2)
      );
      const failed = (await attempts(fail))[0];
      assert.equal(failed.error_type, "http_5xx");
      assert.equal(failed.status_code, 503);
      assert.equal(failed.response_body, "Orders DB down");

      await until("a timeout from the slow app", 8_000, async () => (await attempts(slow)).length);
      const timedOut = (await attempts(slow))[0];
      assert.equal(timedOut.error_type, "timeout");
      assert(Math.abs(timedOut.duration_ms - 5_000) < 500, `took ${timedOut.duration_ms} ms`);
      for (const path of ["/healthy", "/slow", "/fail"]) {
        assert(mostOpen.get(path)! <= 5, `${path} got ${mostOpen.get(path)} at once`);
      }
      return `20 delivered in ${ms} ms`;
    }),

    check("an app is told the format the sender used", async () => {
      const app = await createApp("form");
      // GitHub sends this unless someone picks JSON.
      const format = "application/x-www-form-urlencoded";
      await queue("form", 1, [app], "push", { "content-type": format });
      await until("delivery", 5_000, async () => (await statuses(app)).delivered);
      assert.equal(received.find((r) => r.path === "/form")!.headers["content-type"], format);
    }),

    check("a delivery left by a crashed worker is recorded, then delivered", async () => {
      const app = await createApp("crashed");
      await queueCrashed(app, 1);
      await until("delivery after the crash", 8_000, async () => (await statuses(app)).delivered);
      const tries = await attempts(app);
      assert.deepEqual(tries.map((a) => [a.attempt_number, a.error_type]), [[1, "worker_crash"], [2, null]]);
    }),

    check("a crash on the last try ends as dead", async () => {
      const app = await createApp("last");
      await queueCrashed(app, 5);
      await until("dead", 5_000, async () => (await statuses(app)).dead);
      assert(!received.some((r) => r.path === "/last"));
    }),

    check("a failure on the last try ends as dead", async () => {
      const app = await createApp("last-fail", `${stubUrl}/fail`);
      await queueCrashed(app, 4);
      await pool.query("update deliveries set status = 'pending', locked_until = null, lease_token = null where app_id = $1", [app]);
      await until("dead", 5_000, async () => (await statuses(app)).dead);
    }),

    check("a result with an old lease changes nothing", async () => {
      const app = await createApp("stale");
      const { id, lease_token } = await queueCrashed(app, 1, "+ interval '1 minute'");
      const lease = { id: BigInt(id), lease_token: randomUUID(), attempt_count: 1, retry_profile: "demo" };
      const result = { startedAt: new Date(), durationMs: 1, statusCode: 200 };
      assert.equal(await saveResult(db, lease, result), undefined);
      assert.deepEqual(await statuses(app), { delivering: 1 });
      assert.equal((await attempts(app)).length, 0);
      assert.equal(await saveResult(db, { ...lease, lease_token }, result), "delivered");
    }),

    check("private addresses are blocked, and nothing is sent", async () => {
      const port = new URL(stubUrl).port;
      const blocked = [
        await createApp("metadata", "http://169.254.169.254/", false),
        await createApp("metadata https", "https://169.254.169.254/", false),
        await createApp("blocked", `https://localhost:${port}/blocked`, false),
      ];
      await queue("blocked", 1, blocked);
      for (const app of blocked) {
        await until("a blocked try", 5_000, async () => (await attempts(app)).length);
        assert.equal((await attempts(app))[0].error_type, "blocked_address");
      }
      assert(!received.some((r) => r.path === "/blocked"));
    }),

    check("strange answers are saved and never crash the worker", async () => {
      const [endless, nul, redirect, hangup, refused] = await Promise.all([
        createApp("endless"),
        createApp("nul"),
        createApp("redirect"),
        createApp("hangup"),
        createApp("refused", "http://127.0.0.1:1/"),
      ]);
      await queue("strange", 1, [endless, nul, redirect, hangup, refused]);
      const first = async (app: number) => {
        await until("a saved try", 5_000, async () => (await attempts(app)).length);
        return (await attempts(app))[0];
      };
      const big = await first(endless);
      assert.equal(big.response_body.length, 4_096);
      assert.equal(big.error_type, null);
      assert.equal((await first(nul)).response_body, 'ab {"text":"\\u0000"}');
      assert.equal((await first(redirect)).status_code, 302);
      assert.equal((await first(redirect)).error_type, "network_error");
      assert.equal((await first(hangup)).error_type, "network_error");
      assert.equal((await first(refused)).error_type, "connection_refused");
    }),
  ]);

  await check("seeding again keeps two demo apps, even if one was renamed", async () => {
    const { rows: apps } = await pool.query(
      "select * from apps where mock_mode is not null and id <> all($1::int[]) order by id", [appIds]
    );
    const { rows: sources } = await pool.query("select id, name, signing_secret from sources");
    const ids = apps.map(({ id }) => id);
    assert.equal(ids.length, 2, "run npm run db:seed first");
    try {
      await pool.query("update apps set name = $1 where id = $2", [`${run} renamed`, ids[0]]);
      await promisify(execFile)(process.execPath, ["src/prisma/seed.ts"]);
      const { rows } = await pool.query(
        "select id from apps where mock_mode is not null and id <> all($1::int[]) order by id", [appIds]
      );
      assert.deepEqual(rows.map(({ id }) => id), ids);
    } finally {
      await pool.query(
        "delete from apps where mock_mode is not null and id <> all($1::int[])", [[...ids, ...appIds]]
      );
      for (const app of apps) {
        await pool.query(
          `update apps set name = $2, url = $3, is_active = $4, timeout_ms = $5, max_concurrency = $6,
             retry_profile = $7, mock_mode = $8 where id = $1`,
          [app.id, app.name, app.url, app.is_active, app.timeout_ms, app.max_concurrency, app.retry_profile, app.mock_mode]
        );
      }
      for (const { id, name, signing_secret } of sources) {
        await pool.query("update sources set name = $2, signing_secret = $3 where id = $1", [id, name, signing_secret]);
      }
    }
  });

  await check("killing the worker mid-batch loses nothing", async () => {
    const app = await createApp("crash");
    await queue("crash", 20, [app]);
    await until("the batch to be under way", 3_000, async () => ((await statuses(app)).delivered ?? 0) >= 5);
    worker.kill("SIGKILL");
    await once(worker, "exit");
    const stuck = (await statuses(app)).delivering ?? 0;
    assert(stuck > 0, "the kill missed the batch");
    // Stands in for waiting 30 seconds for the leases to run out.
    await pool.query("update deliveries set locked_until = now() where app_id = $1 and status = 'delivering'", [app]);
    worker = await startWorker();
    await until("all 20 delivered", 10_000, async () => (await statuses(app)).delivered === 20);
    const crashes = (await attempts(app)).filter((a) => a.error_type === "worker_crash");
    assert.equal(crashes.length, stuck);
    return `${stuck} were in progress`;
  });

  await check("two workers share 100 deliveries, and one stops partway", async () => {
    const second = await startWorker();
    const app = await createApp("steady");
    await queue("steady", 100, [app]);
    await until("30 delivered", 5_000, async () => ((await statuses(app)).delivered ?? 0) >= 30);
    const bothBusy = mostOpen.get("/steady")!;
    worker.kill("SIGTERM");
    const [code] = await once(worker, "exit");
    assert.equal(code, 0);
    await until("all 100 delivered", 15_000, async () => (await statuses(app)).delivered === 100);
    const ids = received.filter((r) => r.path === "/steady").map((r) => r.headers["x-webhook-delivery-id"]);
    assert.equal(ids.length, 100);
    assert.equal(new Set(ids).size, 100);
    assert.deepEqual(await statuses(app), { delivered: 100 });
    assert(bothBusy > 5, "only one worker was sending");
    second.kill("SIGTERM");
    assert.equal((await once(second, "exit"))[0], 0);
    return `up to ${bothBusy} at once`;
  });
} finally {
  await Promise.all([...workers].map((child) => {
    child.kill("SIGKILL");
    return once(child, "exit");
  }));
  await pool.query(
    "delete from attempts where delivery_id in (select id from deliveries where app_id = any($1::int[]))",
    [appIds]
  );
  await pool.query("delete from deliveries where app_id = any($1::int[])", [appIds]);
  await pool.query("delete from apps where id = any($1::int[])", [appIds]);
  const { rowCount } = await pool.query("delete from events where starts_with(external_id, $1)", [`${run}_`]);
  console.log(`Removed ${rowCount} test events and ${appIds.length} test apps.`);
  stub.closeAllConnections();
  stub.close();
  await db.close();
  await pool.end();
}

if (failures) {
  console.log(`${failures} checks failed.`);
  process.exitCode = 1;
}
