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

test("accepts event types and bodies it has never seen", () => {
  const read = (body: string) => extractEvent("stripe", body, new Headers());
  assert.equal(read('{"id":"evt_2","type":"brand.new"}').type, "brand.new");
  assert.equal(read('{"id":"evt_3"}').type, "unknown");
  assert.equal(read("[1,2]").type, "unknown");
  for (const body of ["", "not json", "<xml/>"]) {
    assert.equal(read(body).type, "raw/unparsed");
    assert(read(body).externalId);
  }
});
