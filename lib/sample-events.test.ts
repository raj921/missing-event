import assert from "node:assert/strict"
import { test } from "node:test"

import { withResent, type SampleEvent } from "./sample-events.ts"

const event: SampleEvent = {
  id: "a",
  arrived: "02:14",
  source: "Stripe",
  type: "charge.refunded",
  data: {},
  orders: {
    status: "Gave up",
    text: "Gave up 03:12",
    problem: "SKU not found",
    tries: [{ at: "03:12", code: 500, ms: 241 }, { at: "02:14" }],
  },
  analytics: {
    status: "Delivered",
    text: "Delivered",
    tries: [{ at: "02:14", code: 200, ms: 91 }],
  },
}

test("a resend keeps every earlier try and leaves other apps and events alone", () => {
  const other = { ...event, id: "b" }
  const [sent, untouched] = withResent(
    [event, other],
    [{ id: "a", app: "orders" }],
    "08:42"
  )

  assert.equal(sent.orders.status, "Delivered")
  assert.deepEqual(sent.orders.tries.slice(1), event.orders.tries)
  assert.equal(sent.analytics, event.analytics)
  assert.equal(untouched, other)
})
