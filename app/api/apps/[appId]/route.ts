import { NextResponse } from "next/server";
import { readAppSettings } from "@/lib/app-settings";
import { db } from "@/lib/db";

type RouteContext = {
  params: Promise<{ appId: string }>;
};

const VALID_MOCK_MODES = new Set(["healthy", "fail_500", "slow_timeout"] as const);
type MockMode = "healthy" | "fail_500" | "slow_timeout";

/** Takes `{ mock_mode }` for a demo app, or the full settings for any app. */
export async function PATCH(request: Request, { params }: RouteContext) {
  const { appId } = await params;
  const id = Number(appId);

  // The largest id the column can hold. Postgres refuses to look up a bigger one.
  if (!Number.isInteger(id) || id <= 0 || id > 2_147_483_647) {
    return NextResponse.json({ error: "Invalid appId" }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const mockMode = body.mock_mode;
  const changesMode = "mock_mode" in body;
  if (changesMode && (typeof mockMode !== "string" || !VALID_MOCK_MODES.has(mockMode as MockMode))) {
    return NextResponse.json(
      { error: "mock_mode must be healthy, fail_500, or slow_timeout" },
      { status: 400 }
    );
  }

  try {
    const app = await db.orm.public.Apps.where({ id }).first();
    if (!app) {
      return NextResponse.json({ error: "App not found" }, { status: 404 });
    }
    if (!changesMode) {
      const { settings, error } = await readAppSettings(
        body,
        app.mock_mode === null ? undefined : app.url
      );
      if (!settings) return NextResponse.json({ error }, { status: 400 });
      return NextResponse.json(
        await db.orm.public.Apps.where({ id }).updateFirst(settings)
      );
    }
    if (app.mock_mode === null) {
      return NextResponse.json(
        { error: "mock_mode can only be changed on built-in demo apps" },
        { status: 403 }
      );
    }

    const updated = await db.orm.public.Apps.where({ id }).updateFirst({
      mock_mode: mockMode as MockMode,
    });
    return NextResponse.json(updated);
  } catch (error) {
    console.error("[apps] failed to update app:", error);
    return NextResponse.json(
      { error: "Failed to update app" },
      { status: 500 }
    );
  }
}
