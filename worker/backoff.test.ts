import assert from "node:assert/strict";
import { test } from "node:test";

import { nextWait, retryWaits } from "./backoff.ts";

test("even the shortest standard waits outlast a 20-minute outage", () => {
  const total = retryWaits.standard.reduce(
    (sum, _, i) => sum + nextWait("standard", i + 1, 0)!,
    0
  );
  assert(total > 20 * 60_000, `${total} ms`);
});

test("waits stay within 20% and stop after the last try", () => {
  assert.equal(nextWait("demo", 1, 0), 1_600);
  assert.equal(nextWait("demo", 1, 1), 2_400);
  assert.equal(nextWait("demo", 5), undefined);
  assert.equal(nextWait("standard", 12), undefined);
});
