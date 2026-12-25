import assert from "node:assert/strict";
import { test } from "node:test";

import { extractEvent } from "./extract-event.ts";

const order = JSON.stringify({ id: 9001 });

test("two Shopify events about one order never share an id", () => {
  for (const headers of [
    new Headers(),
    new Headers({ "x-shopify-webhook-id": " " }),
  ]) {
    const first = extractEvent("shopify", order, headers);
    const second = extractEvent("shopify", order, headers);
    assert.notEqual(first.externalId, second.externalId);
    assert.notEqual(first.externalId, "9001");
  }
});

test("removes NUL characters, which Postgres can't store", () => {
  const body = JSON.stringify({
    id: "evt_1\0",
    type: "charge\0.failed",
    data: { object: { customer: "\0", receipt_email: "a\0@example.com" } },
  });
  assert.deepEqual(extractEvent("stripe", body, new Headers()), {
    externalId: "evt_1",
    type: "charge.failed",
    customerRef: "a@example.com",
  });
});
