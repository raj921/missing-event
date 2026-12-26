/** One finished try, with times in milliseconds. */
export interface Attempt {
  delivery_id: bigint;
  app_id: number;
  started_at: number;
  finished_at: number;
  error_type: string | null;
}

/** How a delivery stands now. */
export interface DeliveryState {
  id: bigint;
  status: string;
  /** What caused the try that got through, if one did. */
  delivered_by: string | null;
  type: string;
  customer_ref: string | null;
  arrived_at: number;
  /** When its status last changed. */
  settled_at: number;
}

export interface OutageReport {
  appId: number;
  appName: string;
  startedAt: string;
  /** The app's first success after the failures, or null while it is still down. */
  endedAt: string | null;
  events: number;
  paymentsAndOrders: number;
  customers: number;
  /** Events that don't say which customer they belong to, so `customers` can't count them. */
  eventsWithoutCustomer: number;
  /** Why each event first failed, like "38 connection refused, 5 timed out". */
  reasons: string;
  autoRecovered: number;
  resent: number;
  retrying: number;
  needsAttention: number;
  needsAttentionIds: string[];
  /** When each caught event arrived, got through or gave up, in milliseconds. */
  timeline: { arrived: number[]; delivered: number[]; gaveUp: number[] };
}

const reasonText: Record<string, string> = {
  connection_refused: "connection refused",
  timeout: "timed out",
  http_5xx: "answered with a server error",
  http_4xx: "answered with a request error",
  network_error: "hit a network error",
  blocked_address: "blocked as a private address",
};

interface Outage {
  startedAt: number;
  endedAt?: number;
  /** Each event it caught, with the reason it first failed. */
  caught: Map<bigint, string>;
}

function addTo(outage: Outage, attempt: Attempt) {
  if (!outage.caught.has(attempt.delivery_id)) {
    outage.caught.set(attempt.delivery_id, attempt.error_type!);
  }
}

/**
 * Finds one app's outages in its attempts, ordered by finish time. An outage opens
 * at two failures in a row and lasts until the next success. Only an event that has
 * not failed before can open one: when the app works again but a bad order keeps
 * failing, the order is the problem and the app isn't down.
 */
export function findOutages(attempts: Attempt[]): Outage[] {
  const outages: Outage[] = [];
  const failedBefore = new Set<bigint>();
  let open: Outage | undefined;
  let first: Attempt | undefined;

  for (const attempt of attempts) {
    if (!attempt.error_type) {
      if (open) open.endedAt = attempt.finished_at;
      open = first = undefined;
      continue;
    }
    const isNew = !failedBefore.has(attempt.delivery_id);
    failedBefore.add(attempt.delivery_id);

    const last = outages.at(-1);
    if (open) {
      addTo(open, attempt);
    } else if (last?.endedAt && attempt.started_at < last.endedAt) {
      // It was already waiting on the app when the app came back.
      addTo(last, attempt);
    } else if (first && (isNew || attempt.delivery_id === first.delivery_id)) {
      open = { startedAt: first.started_at, caught: new Map() };
      addTo(open, first);
      addTo(open, attempt);
      outages.push(open);
      first = undefined;
    } else if (!first && isNew) {
      first = attempt;
    }
  }
  return outages;
}

function describeReasons(caught: Outage["caught"]) {
  const counts = new Map<string, number>();
  for (const reason of caught.values()) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([reason, count]) => `${count} ${reasonText[reason] ?? reason}`)
    .join(", ");
}

/** Every outage of every app, newest first. */
export function computeReports(
  apps: { id: number; name: string }[],
  attempts: Attempt[],
  deliveries: DeliveryState[]
): OutageReport[] {
  const byId = new Map(deliveries.map((delivery) => [delivery.id, delivery]));

  return apps
    .flatMap((app) =>
      findOutages(attempts.filter((attempt) => attempt.app_id === app.id)).map((outage) => {
        const caught = [...outage.caught.keys()].flatMap((id) => byId.get(id) ?? []);
        const count = (matches: (delivery: DeliveryState) => boolean) =>
          caught.filter(matches).length;
        const dead = caught.filter(({ status }) => status === "dead");
        const customers = caught.flatMap(({ customer_ref }) => customer_ref ?? []);
        return {
          appId: app.id,
          appName: app.name,
          startedAt: new Date(outage.startedAt).toISOString(),
          endedAt: outage.endedAt ? new Date(outage.endedAt).toISOString() : null,
          events: caught.length,
          paymentsAndOrders: count(({ type }) => /^(payment|charge|invoice|checkout|refund|order)/.test(type)),
          customers: new Set(customers).size,
          eventsWithoutCustomer: caught.length - customers.length,
          reasons: describeReasons(outage.caught),
          autoRecovered: count((d) => d.status === "delivered" && d.delivered_by !== "replay"),
          resent: count((d) => d.status === "delivered" && d.delivered_by === "replay"),
          retrying: count(({ status }) => status === "pending" || status === "delivering"),
          needsAttention: dead.length,
          needsAttentionIds: dead.map(({ id }) => id.toString()),
          timeline: {
            arrived: caught.map(({ arrived_at }) => arrived_at),
            delivered: caught
              .filter(({ status }) => status === "delivered")
              .map(({ settled_at }) => settled_at),
            gaveUp: dead.map(({ settled_at }) => settled_at),
          },
        };
      })
    )
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
