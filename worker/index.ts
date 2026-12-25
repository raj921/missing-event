import "dotenv/config";
import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";

import { db } from "../src/prisma/db.ts";
import { appsWithWork, claimDue, reclaimExpired } from "./claim.ts";
import { deliver } from "./deliver.ts";

const POLL_MS = 1_000;
const STUCK_AFTER_MS = 120_000;

let stopping = false;
// Ends the wait between checks early: a finished delivery frees a slot.
let wake = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    stopping = true;
    wake.abort();
  });
}

let lastLoopAt = Date.now();

// Render sets PORT, and restarts the worker when this page stops answering 200.
// It ignores the database, so an outage there doesn't restart the worker too.
const health = createServer((_request, response) => {
  const stuck = Date.now() - lastLoopAt > STUCK_AFTER_MS;
  response.writeHead(stuck ? 503 : 200).end(stuck ? "stuck" : "ok");
});
if (process.env.PORT) health.listen(Number(process.env.PORT), "0.0.0.0");

const inFlight = new Set<Promise<void>>();
const inFlightByApp = new Map<number, number>();

async function startDueDeliveries() {
  const apps = await appsWithWork(db);
  if (apps.some((app) => app.has_expired)) await reclaimExpired(db);

  for (const app of apps) {
    const slots = app.max_concurrency - (inFlightByApp.get(app.id) ?? 0);
    if (stopping || !app.has_due || slots <= 0) continue;

    for (const delivery of await claimDue(db, app.id, slots)) {
      inFlightByApp.set(app.id, (inFlightByApp.get(app.id) ?? 0) + 1);
      const job = deliver(db, delivery)
        // The lease runs out and the delivery is tried again, so nothing is lost.
        .catch((error) => console.error(`[worker] delivery ${delivery.id} not saved:`, error))
        .finally(() => {
          inFlight.delete(job);
          inFlightByApp.set(app.id, inFlightByApp.get(app.id)! - 1);
          wake.abort();
        });
      inFlight.add(job);
    }
  }
}

console.log("[worker] started");
while (!stopping) {
  lastLoopAt = Date.now();
  wake = new AbortController();
  await startDueDeliveries().catch((error) =>
    console.error("[worker] couldn't check for work:", error)
  );
  if (!stopping) await sleep(POLL_MS, undefined, { signal: wake.signal }).catch(() => {});
}

await Promise.all(inFlight);
health.close();
await db.close();
console.log("[worker] stopped");
