import assert from "node:assert/strict";
import { test } from "node:test";

import { computeReports, findOutages, type Attempt, type DeliveryState } from "./compute-reports.ts";

const app = { id: 1, name: "Orders App" };
const MINUTE = 60_000;

/** A try by one delivery, finishing at a minute. No error means it got through. */
const attempt = (delivery: number, minute: number, error_type: string | null = null, ms = 100): Attempt => ({
  delivery_id: BigInt(delivery),
  app_id: 1,
  started_at: minute * MINUTE - ms,
  finished_at: minute * MINUTE,
  error_type,
});
const state = (id: number, status: string, more: Partial<DeliveryState> = {}): DeliveryState => ({
  id: BigInt(id),
  status,
  delivered_by: status === "delivered" ? "auto" : null,
  type: "payment_intent.succeeded",
  customer_ref: `customer-${id}`,
  arrived_at: id,
  settled_at: id * 10,
  ...more,
});

test("failures 10 minutes apart with no success between them are one outage", () => {
  const outages = findOutages([
    attempt(1, 10, "timeout"),
    attempt(1, 20, "timeout"),
    attempt(1, 30, "timeout"),
    attempt(1, 40),
  ]);
  assert.equal(outages.length, 1);
  assert.equal(outages[0].endedAt, 40 * MINUTE);
});

test("a lone failure between successes is not an outage", () => {
  assert.equal(findOutages([attempt(1, 1), attempt(2, 2, "timeout"), attempt(3, 3)]).length, 0);
});

test("bad orders that keep failing after the app is back are not a second outage", () => {
  const outages = findOutages([
    attempt(1, 14, "connection_refused"),
    attempt(2, 21, "connection_refused"),
    attempt(3, 28, "connection_refused"),
    attempt(3, 30),
    attempt(1, 42, "http_5xx"),
    attempt(2, 48, "http_5xx"),
    attempt(1, 52, "http_5xx"),
    attempt(2, 58, "http_5xx"),
  ]);
  assert.equal(outages.length, 1);
  assert.equal(outages[0].endedAt, 30 * MINUTE);
  assert.equal(outages[0].caught.size, 3);
});

test("a new event failing after that is a second outage", () => {
  const outages = findOutages([
    attempt(1, 1, "timeout"),
    attempt(2, 2, "timeout"),
    attempt(2, 3),
    attempt(4, 50, "timeout"),
    attempt(5, 51, "timeout"),
  ]);
  assert.equal(outages.length, 2);
  assert.equal(outages[1].endedAt, undefined);
});

test("tries already waiting when the app comes back belong to that outage", () => {
  const outages = findOutages([
    attempt(1, 10, "timeout"),
    attempt(2, 10.1, "timeout"),
    attempt(3, 10.2),
    attempt(4, 10.21, "timeout", 5_000),
    attempt(5, 10.22, "timeout", 5_000),
  ]);
  assert.equal(outages.length, 1);
  assert.deepEqual([...outages[0].caught.keys()].map(Number), [1, 2, 4, 5]);
});

test("the report counts every caught event once", () => {
  const [report] = computeReports(
    [app],
    [
      attempt(1, 1, "connection_refused"),
      attempt(2, 2, "connection_refused"),
      attempt(3, 3, "timeout"),
      attempt(4, 4, "connection_refused"),
      attempt(1, 5, "timeout"),
      attempt(2, 6),
    ],
    [
      state(1, "dead"),
      state(2, "delivered", { customer_ref: "customer-1" }),
      state(3, "delivered", { delivered_by: "replay" }),
      state(4, "pending", { type: "push", customer_ref: null }),
    ]
  );
  assert.deepEqual(report, {
    appId: 1,
    appName: "Orders App",
    startedAt: new Date(MINUTE - 100).toISOString(),
    endedAt: new Date(6 * MINUTE).toISOString(),
    events: 4,
    paymentsAndOrders: 3,
    customers: 2,
    eventsWithoutCustomer: 1,
    reasons: "3 connection refused, 1 timed out",
    autoRecovered: 1,
    resent: 1,
    retrying: 1,
    needsAttention: 1,
    needsAttentionIds: ["1"],
    timeline: { arrived: [1, 2, 3, 4], delivered: [20, 30], gaveUp: [10] },
  });
});

test("in 500 random histories, outages never overlap and every caught event has one status", () => {
  const statuses = ["pending", "delivering", "delivered", "dead"];
  for (let run = 0; run < 500; run++) {
    const attempts = Array.from({ length: 40 }, (_, i) =>
      attempt(Math.ceil(Math.random() * 12), i + 1, Math.random() < 0.5 ? "timeout" : null, Math.random() * 3 * MINUTE)
    );
    const outages = findOutages(attempts);
    outages.forEach((outage, i) => {
      assert(outage.endedAt || i === outages.length - 1);
      const next = outages[i + 1];
      if (next) assert(next.startedAt >= outage.endedAt!);
    });
    // The database leaves these out, so they must not matter.
    const sent = attempts.filter((a, i) => a.error_type || attempts[i - 1]?.error_type);
    assert.deepEqual(findOutages(sent), outages);

    const deliveries = Array.from({ length: 12 }, (_, i) =>
      state(i + 1, statuses[Math.floor(Math.random() * 4)])
    );
    for (const report of computeReports([app], attempts, deliveries)) {
      assert.equal(
        report.autoRecovered + report.resent + report.retrying + report.needsAttention,
        report.events
      );
    }
  }
});
