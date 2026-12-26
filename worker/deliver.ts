import { BlockedAddressError, safeFetch } from "../lib/net/safe-fetch.ts";
import type { createDb } from "../src/prisma/db.ts";
import { nextWait, type RetryProfile } from "./backoff.ts";

type Db = ReturnType<typeof createDb>;

/** A delivery this worker holds the lease on. */
export interface Lease {
  id: bigint;
  lease_token: string;
  attempt_count: number;
  retry_profile: string;
}

export interface Delivery extends Lease {
  url: string;
  timeout_ms: number;
  built_in: boolean;
  event_id: bigint;
  type: string;
  source: string;
  raw_body: string;
  content_type: string;
}

export interface Result {
  startedAt: Date;
  durationMs: number;
  statusCode?: number;
  errorType?: string;
  errorMessage?: string;
  responseBody?: string;
}

/**
 * Records one try and moves the delivery on, in one statement. Returns the new
 * status, or undefined if the lease was lost and nothing was saved.
 */
export async function saveResult(db: Db, lease: Lease, result: Result) {
  const wait = nextWait(lease.retry_profile as RetryProfile, lease.attempt_count);
  const status = !result.errorType ? "delivered" : wait ? "pending" : "dead";
  // Postgres can't store NUL characters, and the app chooses what it answers.
  const attempt = JSON.stringify(result, (_key, value) =>
    typeof value === "string" ? value.replaceAll("\0", "") : value
  );

  const [saved] = await db.query(
    db.raw.sql`
      WITH result AS (SELECT ${attempt}::jsonb AS r),
      updated AS (
        UPDATE public.deliveries
        SET status = ${status},
            next_attempt_at = CASE WHEN ${status}::text = 'pending'
              THEN now() + ${wait ?? 0}::int * interval '1 millisecond'
              ELSE next_attempt_at END,
            last_error = (SELECT r->>'errorMessage' FROM result),
            locked_until = NULL,
            lease_token = NULL,
            updated_at = now()
        WHERE id = ${lease.id}::bigint
          AND status = 'delivering'
          AND lease_token = ${lease.lease_token}::uuid
        RETURNING id, attempt_count, trigger
      )
      INSERT INTO public.attempts (
        delivery_id, attempt_number, trigger, started_at, duration_ms,
        status_code, error_type, error_message, response_body
      )
      SELECT id, attempt_count, trigger, (r->>'startedAt')::timestamptz,
        (r->>'durationMs')::int, (r->>'statusCode')::int,
        r->>'errorType', r->>'errorMessage', r->>'responseBody'
      FROM updated, result
      RETURNING id
    `
      .returnsRow({ id: "pg/int8@1" })
      .build()
  );
  return saved && status;
}

function describeFailure(error: unknown, timeoutMs: number) {
  const { name, code, message } = error as NodeJS.ErrnoException;
  if (error instanceof BlockedAddressError) {
    return { errorType: "blocked_address", errorMessage: message };
  }
  if (name === "AbortError" || code === "ETIMEDOUT") {
    return { errorType: "timeout", errorMessage: `No answer within ${timeoutMs / 1000} s` };
  }
  if (code === "ECONNREFUSED") {
    return { errorType: "connection_refused", errorMessage: "Connection refused" };
  }
  return { errorType: "network_error", errorMessage: message || code || "Network error" };
}

function describeStatus(status: number) {
  if (status >= 200 && status < 300) return {};
  if (status >= 500) return { errorType: "http_5xx", errorMessage: `HTTP ${status}` };
  if (status >= 400) return { errorType: "http_4xx", errorMessage: `HTTP ${status}` };
  return { errorType: "network_error", errorMessage: `HTTP ${status} redirect, not followed` };
}

async function send(delivery: Delivery): Promise<Result> {
  const startedAt = new Date();
  const start = performance.now();
  const outcome = await safeFetch(delivery.url, {
    allowPrivate: delivery.built_in,
    timeoutMs: delivery.timeout_ms,
    headers: {
      "Content-Type": delivery.content_type,
      "X-Webhook-Event-Id": String(delivery.event_id),
      "X-Webhook-Delivery-Id": String(delivery.id),
      "X-Webhook-Source": delivery.source,
      // The sender chooses the type, and a header can't hold every character.
      "X-Webhook-Type": delivery.type.replace(/[^\x20-\x7e]/g, "?").slice(0, 200),
      "X-Webhook-Attempt": String(delivery.attempt_count),
    },
    body: delivery.raw_body,
  }).then(
    ({ status, body }) => ({ statusCode: status, responseBody: body, ...describeStatus(status) }),
    (error) => describeFailure(error, delivery.timeout_ms)
  );
  return { startedAt, durationMs: Math.round(performance.now() - start), ...outcome };
}

export async function deliver(db: Db, delivery: Delivery) {
  const result = await send(delivery);
  const status = await saveResult(db, delivery, result);
  const outcome = status ?? "lease lost, result dropped";
  console.log(
    `[worker] delivery ${delivery.id} try ${delivery.attempt_count}: ${result.errorMessage ?? "ok"}, ${outcome}`
  );
}
