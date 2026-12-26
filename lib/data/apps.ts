import { db } from "@/lib/db"
import type { OutageReport } from "@/lib/outages/compute-reports"

/** Every app, with how its last try went and its newest outage in `reports`. */
export async function getApps(reports: OutageReport[] = []) {
  const rows = await db.query(
    db.raw.sql`
      SELECT a.id, a.name, a.url, a.timeout_ms, a.max_concurrency, a.retry_profile, a.mock_mode,
        t.error_type AS last_error, t.duration_ms AS last_ms, t.id IS NOT NULL AS tried
      FROM public.apps a
      LEFT JOIN LATERAL (
        SELECT t.id, t.error_type, t.duration_ms
        FROM public.attempts t
        JOIN public.deliveries d ON d.id = t.delivery_id
        WHERE d.app_id = a.id AND t.error_type IS DISTINCT FROM 'worker_crash'
        ORDER BY t.id DESC
        LIMIT 1
      ) t ON true
      WHERE a.is_active
      ORDER BY a.id
    `
      .returnsRow({
        id: "pg/int4@1",
        name: "pg/text@1",
        url: "pg/text@1",
        timeout_ms: "pg/int4@1",
        max_concurrency: "pg/int4@1",
        retry_profile: "pg/text@1",
        mock_mode: { codecId: "pg/text@1", nullable: true },
        last_error: { codecId: "pg/text@1", nullable: true },
        last_ms: { codecId: "pg/int4@1", nullable: true },
        tried: "pg/bool@1",
      })
      .build()
  )
  return rows.map((row) => {
    const outage = reports.find(({ appId }) => appId === row.id)
    return {
      id: row.id,
      name: row.name,
      address: row.url,
      seconds: row.timeout_ms / 1000,
      atOnce: row.max_concurrency,
      retry:
        row.retry_profile === "demo"
          ? ("demo" as const)
          : ("standard" as const),
      /** How a built-in demo app answers. Null for apps people added. */
      mode: row.mock_mode,
      lastTry: row.tried
        ? { ok: row.last_error === null, ms: row.last_ms ?? 0 }
        : null,
      outage: outage
        ? { startedAt: outage.startedAt, endedAt: outage.endedAt }
        : null,
    }
  })
}

export type App = Awaited<ReturnType<typeof getApps>>[number]
