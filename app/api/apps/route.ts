import { NextResponse } from "next/server";
import { readAppSettings } from "@/lib/app-settings";
import { db } from "@/lib/db";

export async function GET() {
  try {
    const apps = await db.orm.public.Apps.orderBy((app) =>
      app.created_at.desc()
    ).all();
    return NextResponse.json(apps);
  } catch (error) {
    console.error("[apps] failed to list apps:", error);
    return NextResponse.json(
      { error: "Failed to fetch apps" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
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

  const { settings, error } = await readAppSettings(body);
  if (!settings) return NextResponse.json({ error }, { status: 400 });

  try {
    const app = await db.orm.public.Apps.create({ ...settings, is_active: true });
    return NextResponse.json(app, { status: 201 });
  } catch (error) {
    console.error("[apps] failed to create app:", error);
    return NextResponse.json(
      { error: "Failed to create app" },
      { status: 500 }
    );
  }
}
