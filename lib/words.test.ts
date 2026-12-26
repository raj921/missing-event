import assert from "node:assert/strict"
import { test } from "node:test"

import {
  answerText,
  appStatus,
  deliveryText,
  duration,
  summarize,
  type DeliverySummary,
} from "./words.ts"

test("durations read like a person would say them", () => {
  assert.equal(duration(0), "1 second")
  assert.equal(duration(45_000), "45 seconds")
  assert.equal(duration(91_000), "91 seconds")
  assert.equal(duration(120_000), "2 minutes")
  assert.equal(duration(20 * 60_000), "20 minutes")
  assert.equal(duration(180 * 60_000), "3 hours")
})

test("a delivery says what happened to it", () => {
  const delivery: DeliverySummary = {
    id: "1",
    appId: 1,
    status: "Delivered",
    tries: 1,
    resent: false,
    at: 5,
    nextAt: 9,
  }
  const text = (change: Partial<DeliverySummary>) =>
    deliveryText({ ...delivery, ...change }, 7, (at) => `at ${at}`)
  assert.equal(text({}), "Delivered")
  assert.equal(text({ tries: 5 }), "Delivered on 5th try")
  assert.equal(text({ tries: 2, resent: true }), "Delivered after resend")
  assert.equal(text({ status: "Gave up" }), "Gave up at 5")
  assert.equal(text({ status: "Retrying" }), "Retrying, next at 9")
  assert.equal(text({ status: "Retrying", nextAt: 6 }), "Retrying now")
})

test("an answer shows the app's own message when it has one", () => {
  const answer = (code: number | null, response: string | null) =>
    answerText({ code, response, errorType: code ? null : "timeout" })
  assert.equal(answer(503, '{"error":"DB down"}'), "503: DB down")
  assert.equal(answer(500, '{"error":{"message":"No SKU"}}'), "500: No SKU")
  assert.equal(answer(502, "<h1>Bad gateway</h1>"), "502: <h1>Bad gateway</h1>")
  assert.equal(answer(500, "null"), "500: null")
  assert.equal(answer(500, ""), "Answered 500")
  assert.equal(answer(null, null), "No answer in time")
})

test("amounts follow the currency, and odd bodies are left alone", () => {
  const stripe = (object: object) => JSON.stringify({ data: { object } })
  assert.equal(
    summarize(
      "Stripe",
      "payment_intent.succeeded",
      stripe({ amount: 8400, currency: "usd" })
    ),
    "$84.00 payment"
  )
  assert.equal(
    summarize(
      "Stripe",
      "payment_intent.succeeded",
      stripe({ amount: 500, currency: "jpy" })
    ),
    "¥500 payment"
  )
  assert.equal(
    summarize(
      "Shopify",
      "orders/paid",
      '{"total_price":"129.50","currency":"USD"}'
    ),
    "$129.50 order"
  )
  for (const body of [
    null,
    "",
    "null",
    "[]",
    "{}",
    stripe({ amount: 1, currency: "??" }),
  ])
    assert.equal(
      summarize("Stripe", "charge.refunded", body),
      undefined,
      String(body)
    )
})

test("an app is failing, working again, working or unused", () => {
  const startedAt = "2026-12-25T02:10:00Z"
  const endedAt = "2026-12-25T02:30:00Z"
  const text = (...[app]: [Parameters<typeof appStatus>[0]]) =>
    appStatus(app, (at) => new Date(at).toISOString().slice(11, 16)).text
  const ok = { ok: true }
  assert.equal(text({ lastTry: null, outage: null }), "No events yet")
  assert.equal(text({ lastTry: ok, outage: null }), "Working")
  assert.equal(
    text({ lastTry: ok, outage: { startedAt, endedAt } }),
    "Working since 02:30"
  )
  assert.equal(
    text({ lastTry: { ok: false }, outage: { startedAt, endedAt: null } }),
    "Failing since 02:10"
  )
  assert.equal(
    text({ lastTry: { ok: false }, outage: null }),
    "The last event failed"
  )
})

test("only money that changed hands is called a payment", () => {
  const body = '{"data":{"object":{"amount":8400,"currency":"usd"}}}'
  const said = (type: string) => summarize("Stripe", type, body)
  assert.equal(said("charge.succeeded"), "$84.00 payment")
  assert.equal(said("charge.failed"), "$84.00 failed payment")
  for (const type of [
    "charge.dispute.created",
    "payment_intent.created",
    "payment_intent.canceled",
    "payout.paid",
    "payout.failed",
  ])
    assert.equal(said(type), undefined, type)
})
