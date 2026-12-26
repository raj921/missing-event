import { db } from "@/lib/db"
import {
  statuses,
  summarize,
  type DeliverySummary,
  type Try,
} from "@/lib/words"

export const PAGE_SIZE = 50
/** The most text of an event body the details panel shows. */
const MAX_BODY = 200_000

export interface EventFilters {
  /** A position in `statuses`, or -1 for all. */
  rank: number
  source: string
  /** An app id, or 0 for all. */
  appId: number
  query: string
  limit: number
}

export interface EventRow {
  id: string
  at: number
  source: string
  type: string
  customer: string | null
  deliveries: DeliverySummary[]
}

type StoredDelivery = Omit<DeliverySummary, "status"> & { rank: number }

const withStatus = (stored: unknown): DeliverySummary[] =>
  (stored as StoredDelivery[] | null)?.map(({ rank, ...delivery }) => ({
    ...delivery,
    status: statuses[rank],
  })) ?? []

/** The events page: one page of rows, and how many events each tab holds. */
export async function getEvents({
  rank,
  source,
  appId,
  query,
  limit,
}: EventFilters) {
  const search = `%${query.trim().replace(/[\\%_]/g, "\\$&")}%`
  // shortcut: reads every event on each load, add paging by date past about 50,000 events.
  // One statement, so the counts always match the rows.
  const [row] = await db.query(
    db.raw.sql`
      WITH ranked AS (
        -- A try counts as soon as it starts, so the first one in progress hasn't failed yet.
        SELECT d.id, d.event_id, d.app_id, d.attempt_count, d.trigger, d.updated_at, d.next_attempt_at,
          CASE
            WHEN d.status = 'dead' THEN 0
            WHEN d.status = 'delivered' THEN 3
            WHEN d.attempt_count > (d.status = 'delivering')::int THEN 1
            ELSE 2
          END AS rank
        FROM public.deliveries d
        JOIN public.apps a ON a.id = d.app_id AND a.is_active
      ),
      by_event AS (
        SELECT event_id, min(rank) FILTER (WHERE ${appId}::int IN (0, app_id)) AS rank
        FROM ranked
        GROUP BY event_id
      ),
      matching AS (
        SELECT e.id, e.received_at, e.type, e.customer_ref, s.name AS source, r.rank
        FROM public.events e
        JOIN public.sources s ON s.id = e.source_id
        LEFT JOIN by_event r ON r.event_id = e.id
        WHERE ${source}::text IN ('', s.slug)
          AND concat_ws(' ', e.customer_ref, s.name, e.type, e.id, e.external_id) ILIKE ${search}
      ),
      shown AS (
        SELECT * FROM matching WHERE ${appId}::int = 0 OR rank IS NOT NULL
      ),
      page AS (
        SELECT * FROM shown
        WHERE ${rank}::int IN (-1, rank)
        ORDER BY rank IS NOT DISTINCT FROM 0 DESC, received_at DESC, id DESC
        LIMIT ${limit}
      )
      SELECT
        (SELECT count(*)::int FROM public.events) AS total,
        (SELECT jsonb_build_array(count(*), count(*) FILTER (WHERE rank = 0),
           count(*) FILTER (WHERE rank = 1), count(*) FILTER (WHERE rank = 2),
           count(*) FILTER (WHERE rank = 3)) FROM shown) AS counts,
        (SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id::text,
           'at', floor(extract(epoch FROM p.received_at) * 1000),
           'source', p.source,
           'type', p.type,
           'customer', p.customer_ref,
           'deliveries', (
             SELECT jsonb_agg(jsonb_build_object(
               'id', r.id::text, 'appId', r.app_id, 'rank', r.rank, 'tries', r.attempt_count,
               'resent', r.trigger = 'replay',
               'at', floor(extract(epoch FROM r.updated_at) * 1000),
               'nextAt', floor(extract(epoch FROM r.next_attempt_at) * 1000)))
             FROM ranked r WHERE r.event_id = p.id)
         ) ORDER BY p.rank IS NOT DISTINCT FROM 0 DESC, p.received_at DESC, p.id DESC), '[]') FROM page p) AS rows
    `
      .returnsRow({
        total: "pg/int4@1",
        counts: "pg/jsonb@1",
        rows: "pg/jsonb@1",
      })
      .build()
  )
  const [all, ...byStatus] = row.counts as number[]
  return {
    now: Date.now(),
    total: row.total,
    counts: { all, byStatus },
    rows: (row.rows as unknown as EventRow[]).map((event) => ({
      ...event,
      deliveries: withStatus(event.deliveries),
    })),
  }
}

// The site is public, and stored headers include ones our host added, like internal tokens.
const senderHeader =
  /^(content-type|user-agent|stripe-|x-shopify-|x-github-|x-hub-)/

/** One event with every try, or null if it doesn't exist. */
export async function getEventDetails(id: string) {
  if (!/^[1-9]\d{0,17}$/.test(id)) return null
  const [row] = await db.query(
    db.raw.sql`
      SELECT e.type, e.customer_ref, s.name AS source, e.headers,
        left(e.raw_body, ${MAX_BODY}) AS body,
        length(e.raw_body) > ${MAX_BODY} AS body_cut,
        (extract(epoch FROM e.received_at) * 1000)::float8 AS at,
        (SELECT jsonb_agg(jsonb_build_object(
           'id', d.id::text,
           'appId', d.app_id,
           'rank', CASE
             WHEN d.status = 'dead' THEN 0
             WHEN d.status = 'delivered' THEN 3
             WHEN d.attempt_count > (d.status = 'delivering')::int THEN 1
             ELSE 2
           END,
           'tries', d.attempt_count,
           'resent', d.trigger = 'replay',
           'at', floor(extract(epoch FROM d.updated_at) * 1000),
           'nextAt', floor(extract(epoch FROM d.next_attempt_at) * 1000),
           'history', (
             SELECT coalesce(jsonb_agg(jsonb_build_object(
               'id', t.id::text,
               'at', floor(extract(epoch FROM t.started_at) * 1000),
               'ms', t.duration_ms,
               'code', t.status_code,
               'errorType', t.error_type,
               'errorMessage', t.error_message,
               'response', t.response_body,
               'resent', t.trigger = 'replay') ORDER BY t.id DESC), '[]')
             FROM public.attempts t WHERE t.delivery_id = d.id)
         ) ORDER BY d.app_id)
         FROM public.deliveries d
         JOIN public.apps a ON a.id = d.app_id AND a.is_active
         WHERE d.event_id = e.id) AS deliveries
      FROM public.events e
      JOIN public.sources s ON s.id = e.source_id
      WHERE e.id = ${id}::bigint
    `
      .returnsRow({
        type: "pg/text@1",
        customer_ref: { codecId: "pg/text@1", nullable: true },
        source: "pg/text@1",
        headers: "pg/jsonb@1",
        body: "pg/text@1",
        body_cut: "pg/bool@1",
        at: "pg/float8@1",
        deliveries: { codecId: "pg/jsonb@1", nullable: true },
      })
      .build()
  )
  if (!row) return null
  return {
    id,
    at: row.at,
    source: row.source,
    type: row.type,
    customer: row.customer_ref,
    summary: row.body_cut
      ? undefined
      : summarize(row.source, row.type, row.body),
    body: row.body,
    bodyCut: row.body_cut,
    headers: Object.entries(row.headers as Record<string, string>).filter(
      ([name]) => senderHeader.test(name)
    ),
    deliveries: withStatus(row.deliveries) as (DeliverySummary & {
      history: Try[]
    })[],
  }
}

export type EventDetails = NonNullable<
  Awaited<ReturnType<typeof getEventDetails>>
>

/** What Home says first: how much is waiting, and the newest events that gave up. */
export async function getOverview() {
  const [[totals], rows, apps] = await Promise.all([
    db.query(
      db.raw.sql`
        SELECT
          (SELECT count(*)::int FROM public.events) AS events,
          (SELECT count(*)::int FROM public.events WHERE received_at > now() - interval '24 hours') AS last_day,
          count(DISTINCT d.event_id) FILTER (WHERE d.status = 'dead')::int AS gave_up,
          count(DISTINCT d.event_id) FILTER (WHERE d.status IN ('pending', 'delivering'))::int AS waiting
        FROM public.deliveries d
        JOIN public.apps a ON a.id = d.app_id AND a.is_active
      `
        .returnsRow({
          events: "pg/int4@1",
          last_day: "pg/int4@1",
          gave_up: "pg/int4@1",
          waiting: "pg/int4@1",
        })
        .build()
    ),
    db.query(
      db.raw.sql`
        SELECT d.id::text AS id, d.event_id::text AS event_id, a.name AS app, s.name AS source,
          e.type, e.customer_ref,
          CASE WHEN length(e.raw_body) < ${MAX_BODY} THEN e.raw_body END AS body,
          (extract(epoch FROM e.received_at) * 1000)::float8 AS arrived,
          (extract(epoch FROM d.updated_at) * 1000)::float8 AS gave_up,
          t.status_code, t.error_type, t.response_body
        FROM public.deliveries d
        JOIN public.apps a ON a.id = d.app_id AND a.is_active
        JOIN public.events e ON e.id = d.event_id
        JOIN public.sources s ON s.id = e.source_id
        LEFT JOIN LATERAL (
          SELECT * FROM public.attempts WHERE delivery_id = d.id ORDER BY id DESC LIMIT 1
        ) t ON true
        WHERE d.status = 'dead'
        ORDER BY e.received_at DESC, d.id DESC
        LIMIT 5
      `
        .returnsRow({
          id: "pg/text@1",
          event_id: "pg/text@1",
          app: "pg/text@1",
          source: "pg/text@1",
          type: "pg/text@1",
          customer_ref: { codecId: "pg/text@1", nullable: true },
          body: { codecId: "pg/text@1", nullable: true },
          arrived: "pg/float8@1",
          gave_up: "pg/float8@1",
          status_code: { codecId: "pg/int4@1", nullable: true },
          error_type: { codecId: "pg/text@1", nullable: true },
          response_body: { codecId: "pg/text@1", nullable: true },
        })
        .build()
    ),
    db.query(
      db.raw.sql`
        SELECT a.id, a.name FROM public.apps a
        WHERE a.is_active
          AND EXISTS (SELECT 1 FROM public.deliveries d WHERE d.app_id = a.id AND d.status = 'dead')
        ORDER BY a.id
      `
        .returnsRow({ id: "pg/int4@1", name: "pg/text@1" })
        .build()
    ),
  ])
  return {
    now: Date.now(),
    events: totals.events,
    lastDay: totals.last_day,
    gaveUp: totals.gave_up,
    waiting: totals.waiting,
    /** The apps holding events that gave up. */
    gaveUpApps: apps,
    needsYou: rows.map(({ body, ...row }) => ({
      ...row,
      summary: summarize(row.source, row.type, body),
    })),
  }
}

export type Overview = Awaited<ReturnType<typeof getOverview>>

/** How each app is doing with the given events, for the Send test events page. */
export async function getSendResults(eventIds: string[]) {
  return db.query(
    db.raw.sql`
      SELECT a.id, a.name,
        count(*) FILTER (WHERE d.status = 'delivered')::int AS delivered,
        count(*) FILTER (WHERE d.status = 'dead')::int AS gave_up,
        count(*) FILTER (WHERE d.status IN ('pending', 'delivering')
          AND d.attempt_count > (d.status = 'delivering')::int)::int AS retrying,
        count(*) FILTER (WHERE d.status IN ('pending', 'delivering')
          AND d.attempt_count <= (d.status = 'delivering')::int)::int AS sending,
        (array_agg(d.last_error) FILTER (WHERE d.last_error IS NOT NULL))[1] AS last_error
      FROM public.deliveries d
      JOIN public.apps a ON a.id = d.app_id
      WHERE d.event_id = ANY(string_to_array(${eventIds.join(",")}, ',')::bigint[])
      GROUP BY a.id
      ORDER BY a.id
    `
      .returnsRow({
        id: "pg/int4@1",
        name: "pg/text@1",
        delivered: "pg/int4@1",
        gave_up: "pg/int4@1",
        retrying: "pg/int4@1",
        sending: "pg/int4@1",
        last_error: { codecId: "pg/text@1", nullable: true },
      })
      .build()
  )
}

export type SendResult = Awaited<ReturnType<typeof getSendResults>>[number]
