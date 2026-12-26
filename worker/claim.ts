import { randomUUID } from "node:crypto";

import type { createDb } from "../src/prisma/db.ts";
import { saveResult, type Delivery } from "./deliver.ts";

type Db = ReturnType<typeof createDb>;

/** Apps with something to do. The one query an idle worker runs. */
export function appsWithWork(db: Db) {
  return db.query(
    db.raw.sql`
      SELECT id, max_concurrency, has_due, has_expired
      FROM public.apps a
      CROSS JOIN LATERAL (
        SELECT
          a.is_active AND EXISTS (
            SELECT 1 FROM public.deliveries
            WHERE app_id = a.id AND status = 'pending' AND next_attempt_at <= now()
          ) AS has_due,
          EXISTS (
            SELECT 1 FROM public.deliveries
            WHERE app_id = a.id AND status = 'delivering' AND locked_until < now()
          ) AS has_expired
      ) work
      WHERE has_due OR has_expired
    `
      .returnsRow({
        id: "pg/int4@1",
        max_concurrency: "pg/int4@1",
        has_due: "pg/bool@1",
        has_expired: "pg/bool@1",
      })
      .build()
  );
}

/** Ends tries whose worker died. The lease check in saveResult makes this safe to race. */
export async function reclaimExpired(db: Db) {
  const expired = await db.query(
    db.raw.sql`
      SELECT d.id, d.lease_token, d.attempt_count, a.retry_profile, d.updated_at::text AS claimed_at
      FROM public.deliveries d
      JOIN public.apps a ON a.id = d.app_id
      WHERE d.status = 'delivering' AND d.locked_until < now()
      LIMIT 100
    `
      .returnsRow({
        id: "pg/int8@1",
        lease_token: "pg/uuid@1",
        attempt_count: "pg/int4@1",
        retry_profile: "pg/text@1",
        claimed_at: "pg/text@1",
      })
      .build()
  );
  for (const { claimed_at, ...lease } of expired) {
    await saveResult(db, lease, {
      startedAt: new Date(claimed_at),
      // Nobody saw how long the try ran.
      durationMs: 0,
      errorType: "worker_crash",
      errorMessage: "Our worker stopped before it could save the result",
    });
  }
}

/** Takes up to `slots` due deliveries for one app. The try counts from here on. */
export async function claimDue(db: Db, appId: number, slots: number): Promise<Delivery[]> {
  return db.query(
    db.raw.sql`
      WITH due AS (
        SELECT id FROM public.deliveries
        WHERE app_id = ${appId} AND status = 'pending' AND next_attempt_at <= now()
        ORDER BY next_attempt_at
        LIMIT ${slots}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE public.deliveries d
      SET status = 'delivering',
          attempt_count = d.attempt_count + 1,
          lease_token = ${randomUUID()}::uuid,
          locked_until = now() + (a.timeout_ms + 25000) * interval '1 millisecond',
          updated_at = now()
      FROM due, public.apps a, public.events e, public.sources s
      WHERE d.id = due.id AND a.id = d.app_id AND e.id = d.event_id AND s.id = e.source_id
      RETURNING d.id, d.lease_token, d.attempt_count, a.retry_profile, a.url, a.timeout_ms,
        a.mock_mode IS NOT NULL AS built_in, d.event_id, e.type, s.slug AS source, e.raw_body,
        COALESCE(e.headers->>'content-type', 'application/json') AS content_type
    `
      .returnsRow({
        id: "pg/int8@1",
        lease_token: "pg/uuid@1",
        attempt_count: "pg/int4@1",
        retry_profile: "pg/text@1",
        url: "pg/text@1",
        timeout_ms: "pg/int4@1",
        built_in: "pg/bool@1",
        event_id: "pg/int8@1",
        type: "pg/text@1",
        source: "pg/text@1",
        raw_body: "pg/text@1",
        content_type: "pg/text@1",
      })
      .build()
  );
}
