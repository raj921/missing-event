import { NextResponse } from "next/server";
import { db } from "@/lib/db";

const MAX_IDS = 1_000;

/** Reads delivery ids, sent as numbers or strings. Undefined when any of them isn't one. */
function readIds(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_IDS) return;
  const ids = value.map(String);
  if (ids.every((id) => /^[1-9]\d{0,17}$/.test(id))) return [...new Set(ids)];
}

/**
 * Sends deliveries again from their first try. Earlier attempts stay as they are.
 * Checking the status inside the update means a double click sends them once.
 */
async function replay(target: { ids: string[] } | { appId: number }, includeDelivered: boolean) {
  const ids = "ids" in target ? target.ids.join(",") : "";
  const appId = "appId" in target ? target.appId : 0;
  const rows = await db.query(
    db.raw.sql`
      WITH targets AS (
        SELECT id, row_number() OVER (PARTITION BY app_id ORDER BY event_id) - 1 AS position
        FROM public.deliveries
        WHERE (app_id = ${appId} OR id = ANY(string_to_array(${ids}, ',')::bigint[]))
          AND (status = 'dead' OR (${includeDelivered}::bool AND status = 'delivered'))
      )
      UPDATE public.deliveries d
      SET status = 'pending',
          trigger = 'replay',
          attempt_count = 0,
          -- 25 at a time, 2 seconds apart, so an app that just came back isn't flooded.
          next_attempt_at = now() + (t.position / 25) * interval '2 seconds',
          last_error = NULL,
          updated_at = now()
      FROM targets t
      WHERE d.id = t.id
        AND (d.status = 'dead' OR (${includeDelivered}::bool AND d.status = 'delivered'))
      RETURNING d.id
    `
      .returnsRow({ id: "pg/int8@1" })
      .build()
  );
  return rows.map((row) => row.id.toString());
}

/**
 * Takes `{ deliveryId }`, `{ deliveryIds }` or `{ appId, status: "dead" }`.
 * Delivered events are skipped unless the caller also sends `includeDelivered: true`.
 */
export async function POST(request: Request) {
  const input = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const ids = readIds(input?.deliveryIds ?? [input?.deliveryId]);
  const appId = input?.appId;

  try {
    if (ids) {
      const resent = await replay({ ids }, input?.includeDelivered === true);
      const sent = new Set(resent);
      return NextResponse.json({ resent, skipped: ids.filter((id) => !sent.has(id)) });
    }
    if (
      typeof appId === "number" &&
      Number.isInteger(appId) &&
      appId > 0 &&
      appId <= 2_147_483_647 &&
      input?.status === "dead"
    ) {
      return NextResponse.json({ resent: await replay({ appId }, false), skipped: [] });
    }
  } catch (error) {
    console.error("[replay] failed to resend:", error);
    return NextResponse.json({ error: "Failed to resend" }, { status: 500 });
  }
  return NextResponse.json(
    { error: `Send deliveryId, up to ${MAX_IDS} deliveryIds, or appId with status "dead"` },
    { status: 400 }
  );
}
