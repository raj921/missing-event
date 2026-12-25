import "dotenv/config";
import { setTimeout as sleep } from "node:timers/promises";

import { db } from "../src/prisma/db.ts";

const HEARTBEAT_MS = 30_000;

const stopping = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => stopping.abort());
}

while (!stopping.signal.aborted) {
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

await db.close();
console.log("[worker] stopped");
