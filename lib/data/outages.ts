import { db } from "@/lib/db";
import { computeReports } from "@/lib/outages/compute-reports";

/** Outage Reports for the last 7 days, newest first. */
export async function getOutageReports() {
  const apps = await db.orm.public.Apps.select("id", "name").all();
  // Successes that follow a success can't change a report, so they stay in the database.
  const attempts = await db.query(
    db.raw.sql`
      SELECT delivery_id, app_id, error_type,
        (extract(epoch FROM started_at) * 1000)::float8 AS started_at,
        (extract(epoch FROM finished_at) * 1000)::float8 AS finished_at
      FROM (
        SELECT *, lag(error_type) OVER (PARTITION BY app_id ORDER BY finished_at, id) AS previous_error
        FROM (
          SELECT t.id, t.delivery_id, d.app_id, t.error_type, t.started_at,
            t.started_at + t.duration_ms * interval '1 millisecond' AS finished_at
          FROM public.attempts t
          JOIN public.deliveries d ON d.id = t.delivery_id
          -- A crash of our own worker says nothing about the app.
          WHERE t.started_at > now() - interval '7 days'
            AND t.error_type IS DISTINCT FROM 'worker_crash'
        ) finished
      ) ordered
      WHERE error_type IS NOT NULL OR previous_error IS NOT NULL
      ORDER BY finished_at, id
    `
      .returnsRow({
        delivery_id: "pg/int8@1",
        app_id: "pg/int4@1",
        error_type: { codecId: "pg/text@1", nullable: true },
        started_at: "pg/float8@1",
        finished_at: "pg/float8@1",
      })
      .build()
  );
  if (attempts.length === 0) return [];

  const deliveries = await db.query(
    db.raw.sql`
      SELECT d.id, d.status, e.type, e.customer_ref,
        (extract(epoch FROM e.received_at) * 1000)::float8 AS arrived_at,
        (extract(epoch FROM d.updated_at) * 1000)::float8 AS settled_at,
        (SELECT t.trigger FROM public.attempts t
         WHERE t.delivery_id = d.id AND t.error_type IS NULL
         ORDER BY t.id DESC LIMIT 1) AS delivered_by
      FROM public.deliveries d
      JOIN public.events e ON e.id = d.event_id
      WHERE EXISTS (
        SELECT 1 FROM public.attempts t
        WHERE t.delivery_id = d.id
          AND t.error_type IS NOT NULL
          AND t.started_at > now() - interval '7 days'
      )
    `
      .returnsRow({
        id: "pg/int8@1",
        status: "pg/text@1",
        type: "pg/text@1",
        customer_ref: { codecId: "pg/text@1", nullable: true },
        delivered_by: { codecId: "pg/text@1", nullable: true },
        arrived_at: "pg/float8@1",
        settled_at: "pg/float8@1",
      })
      .build()
  );
  return computeReports(apps, attempts, deliveries);
}
