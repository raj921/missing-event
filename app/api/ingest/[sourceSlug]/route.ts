import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { extractEvent } from "@/lib/ingest/extract-event";
import { verifySignature } from "@/lib/ingest/verify-signature";

type RouteContext = {
  params: Promise<{ sourceSlug: string }>;
};

type SaveResult =
  | { status: "duplicate" }
  | { status: "accepted"; eventId: string; deliveriesCreated: number };

function headersToObject(headers: Headers): Record<string, string> {
  const result: Record<string, string> = {};
  headers.forEach((value, key) => {
    result[key] = value;
  });
  return result;
}

async function saveEventWithDeliveries(input: {
  sourceId: number;
  externalId: string;
  type: string;
  customerRef: string | null;
  headers: Record<string, string>;
  rawBody: string;
}): Promise<SaveResult> {
  const headersJson = JSON.stringify(input.headers);
  const customerRefValue = input.customerRef ?? "";

  const plan = db.raw.sql`
    WITH inserted_event AS (
      INSERT INTO public.events (
        source_id,
        external_id,
        type,
        customer_ref,
        headers,
        raw_body
      )
      VALUES (
        ${input.sourceId},
        ${input.externalId},
        ${input.type},
        NULLIF(${customerRefValue}, ''),
        ${headersJson}::jsonb,
        ${input.rawBody}
      )
      ON CONFLICT (source_id, external_id) DO NOTHING
      RETURNING id
    ),
    inserted_deliveries AS (
      INSERT INTO public.deliveries (event_id, app_id)
      SELECT e.id, a.id
      FROM inserted_event e
      CROSS JOIN public.apps a
      WHERE a.is_active = true
      RETURNING id
    )
    SELECT
      COALESCE((SELECT id FROM inserted_event), 0)::bigint AS event_id,
      (SELECT COUNT(*)::int FROM inserted_deliveries) AS deliveries_created
  `
    .returnsRow({ event_id: "pg/int8@1", deliveries_created: "pg/int4@1" })
    .build();

  const [row] = await db.query(plan);
  if (!row || row.event_id === BigInt(0)) {
    return { status: "duplicate" };
  }

  return {
    status: "accepted",
    eventId: row.event_id.toString(),
    deliveriesCreated: row.deliveries_created,
  };
}

export async function POST(request: Request, { params }: RouteContext) {
  const { sourceSlug } = await params;
  const rawBody = await request.text();

  try {
    const source = await db.orm.public.Source.where({ slug: sourceSlug }).first();
    if (!source) {
      return NextResponse.json({ error: "Unknown source" }, { status: 404 });
    }

    const isValid = verifySignature(
      sourceSlug,
      rawBody,
      request.headers,
      source.signing_secret
    );
    if (!isValid) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    const event = extractEvent(sourceSlug, rawBody, request.headers);
    const headers = headersToObject(request.headers);

    const saved = await saveEventWithDeliveries({
      sourceId: source.id,
      externalId: event.externalId,
      type: event.type,
      customerRef: event.customerRef,
      headers,
      rawBody,
    });

    if (saved.status === "duplicate") {
      return NextResponse.json({ status: "duplicate" }, { status: 200 });
    }

    return NextResponse.json(saved, { status: 202 });
  } catch (error) {
    console.error("[ingest] failed to persist webhook:", error);
    return NextResponse.json(
      { error: "Failed to persist webhook" },
      { status: 500 }
    );
  }
}
