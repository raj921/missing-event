import "dotenv/config";
import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";

import { db } from "../src/prisma/db.ts";

const HEARTBEAT_MS = 30_000;
const STUCK_AFTER_MS = 120_000;

const stopping = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => stopping.abort());
}

let lastLoopAt = Date.now();

// Render sets PORT, and restarts the worker when this page stops answering 200.
// It ignores the database, so an outage there doesn't restart the worker too.
const health = createServer((_request, response) => {
  const stuck = Date.now() - lastLoopAt > STUCK_AFTER_MS;
  response.writeHead(stuck ? 503 : 200).end(stuck ? "stuck" : "ok");
});
if (process.env.PORT) health.listen(Number(process.env.PORT), "0.0.0.0");

while (!stopping.signal.aborted) {
  lastLoopAt = Date.now();
  try {
    await db.query(
      db.raw.sql`SELECT 1 AS ok`.returnsRow({ ok: "pg/int4@1" }).build()
    );
    console.log("[worker] heartbeat");
  } catch (error) {
    console.error("[worker] database check failed:", error);
  }
  await sleep(HEARTBEAT_MS, undefined, { signal: stopping.signal }).catch(
    () => {}
  );
}

health.close();
await db.close();
console.log("[worker] stopped");
