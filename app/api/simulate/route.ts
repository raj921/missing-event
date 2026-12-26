import { randomInt, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { POST as ingest } from "@/app/api/ingest/[sourceSlug]/route";
import { db } from "@/lib/db";
import { signPayload } from "@/lib/ingest/verify-signature";

type SourceSlug = Parameters<typeof signPayload>[0];

// Made-up people, so an Outage Report has several customers to count.
const customers = [
  "maya.lindqvist@example.com",
  "t.okafor@example.com",
  "sara.jensen@example.com",
  "m.rossi@example.com",
  "priya.nair@example.com",
];
const repository = { id: 48210, full_name: "riya-store/orders" };

const customer = () => customers[randomInt(customers.length)];
const cents = () => randomInt(1_500, 25_000);
const id = (prefix: string) => prefix + randomUUID().replaceAll("-", "");

function payment(status: string) {
  const amount = cents();
  return {
    id: id("pi_"),
    object: "payment_intent",
    amount,
    amount_received: status === "succeeded" ? amount : 0,
    currency: "usd",
    receipt_email: customer(),
    status,
  };
}

function order() {
  return {
    id: randomInt(1_000_000_000, 9_999_999_999),
    name: `#${randomInt(1_000, 9_999)}`,
    total_price: (cents() / 100).toFixed(2),
    currency: "USD",
    created_at: new Date().toISOString(),
    customer: { id: randomInt(1_000_000, 9_999_999), email: customer() },
    line_items: [{ sku: "TEE-BLK-M", title: "Black tee, M", quantity: randomInt(1, 4) }],
  };
}

const samples: Record<SourceSlug, Record<string, () => object>> = {
  stripe: {
    "payment_intent.succeeded": () => payment("succeeded"),
    "payment_intent.payment_failed": () => ({
      ...payment("requires_payment_method"),
      last_payment_error: { code: "card_declined", message: "Your card was declined." },
    }),
    "charge.refunded": () => {
      const amount = cents();
      return {
        id: id("ch_"),
        object: "charge",
        amount,
        amount_refunded: amount,
        currency: "usd",
        receipt_email: customer(),
        refunded: true,
      };
    },
  },
  shopify: {
    "orders/paid": () => ({ ...order(), financial_status: "paid" }),
    "orders/create": () => ({ ...order(), financial_status: "pending" }),
    "orders/updated": () => ({ ...order(), financial_status: "paid", note: "Address changed" }),
  },
  github: {
    push: () => ({
      ref: "refs/heads/main",
      after: id(""),
      repository,
      commits: [{ id: id(""), message: "Fix stock count" }],
    }),
    release: () => ({
      action: "published",
      release: { id: randomInt(1_000_000), tag_name: "v2.4.0" },
      repository,
    }),
    deployment_status: () => ({
      deployment_status: { id: randomInt(1_000_000), state: "success", environment: "production" },
      repository,
    }),
  },
};

function buildWebhook(source: SourceSlug, type: string, secret: string) {
  const sample = samples[source][type]();
  const body = JSON.stringify(
    source === "stripe"
      ? {
          id: id("evt_"),
          object: "event",
          type,
          created: Math.floor(Date.now() / 1000),
          data: { object: sample },
        }
      : sample
  );
  const headers: Record<string, string> = {
    "content-type": "application/json",
    ...signPayload(source, body, secret),
  };
  if (source === "shopify") {
    headers["x-shopify-topic"] = type;
    headers["x-shopify-webhook-id"] = randomUUID();
  }
  if (source === "github") {
    headers["x-github-event"] = type;
    headers["x-github-delivery"] = randomUUID();
  }
  return { body, headers };
}

/** Sends 1 or 100 signed sample events through the same handler as real webhooks. */
export async function POST(request: Request) {
  const input = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const source = input?.source as SourceSlug;
  const type = input?.type as string;
  const count = input?.count ?? 1;

  if (!Object.hasOwn(samples, String(source))) {
    return NextResponse.json({ error: "source must be stripe, shopify or github" }, { status: 400 });
  }
  if (!Object.hasOwn(samples[source], String(type))) {
    return NextResponse.json(
      { error: `type must be one of: ${Object.keys(samples[source]).join(", ")}` },
      { status: 400 }
    );
  }
  if (count !== 1 && count !== 100) {
    return NextResponse.json({ error: "count must be 1 or 100" }, { status: 400 });
  }

  try {
    const saved = await db.orm.public.Source.where({ slug: source }).first();
    if (!saved) throw new Error(`No "${source}" source. Run npm run db:seed first.`);

    const results = await Promise.all(
      Array.from({ length: count }, async () => {
        const response = await ingest(
          new Request(new URL(`/api/ingest/${source}`, request.url), {
            method: "POST",
            ...buildWebhook(source, type, saved.signing_secret),
          }),
          { params: Promise.resolve({ sourceSlug: source }) }
        );
        const { eventId } = (await response.json()) as { eventId?: string };
        return eventId;
      })
    );
    const eventIds = results.filter((eventId) => eventId !== undefined);
    const failed = count - eventIds.length;
    return NextResponse.json({ eventIds, failed }, { status: failed ? 500 : 202 });
  } catch (error) {
    console.error("[simulate] failed to send sample events:", error);
    return NextResponse.json({ error: "Failed to send sample events" }, { status: 500 });
  }
}
