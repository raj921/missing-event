import { NextResponse } from "next/server";
import { db } from "@/lib/db";

type RouteContext = {
  params: Promise<{ appId: string }>;
};

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });
}

export async function POST(request: Request, { params }: RouteContext) {
  const { appId } = await params;
  const id = Number(appId);

  // The largest id the column can hold. Postgres refuses to look up a bigger one.
  if (!Number.isInteger(id) || id <= 0 || id > 2_147_483_647) {
    return NextResponse.json({ error: "Invalid appId" }, { status: 400 });
  }

  try {
    const app = await db.orm.public.Apps.where({ id }).first();
    if (!app || app.mock_mode === null) {
      return NextResponse.json({ error: "App not found" }, { status: 404 });
    }

    const eventId = request.headers.get("x-webhook-event-id");

    switch (app.mock_mode) {
      case "healthy":
        return NextResponse.json({ ok: true, eventId }, { status: 200 });
      case "fail_500":
        return NextResponse.json(
          { error: "Orders DB connection refused" },
          { status: 503 }
        );
      case "slow_timeout":
        await sleep(8_000, request.signal);
        return NextResponse.json({ error: "Gateway timeout" }, { status: 504 });
    }
  } catch (error) {
    console.error("[mock-apps] failed to handle webhook:", error);
    return NextResponse.json(
      { error: "Failed to handle mock webhook" },
      { status: 500 }
    );
  }
}
