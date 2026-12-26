import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { NextResponse } from "next/server";
import { checkAddress } from "@/lib/check-address";
import { db } from "@/lib/db";
import { isPublicAddress } from "@/lib/net/safe-fetch";

async function validateAppUrl(rawUrl: string): Promise<string | null> {
  const trimmed = rawUrl.trim();
  const formatError = checkAddress(trimmed);
  if (formatError) return formatError;

  const parsed = new URL(trimmed);
  if (parsed.protocol !== "https:") {
    return "This address isn’t secure. Use one that starts with https://.";
  }
  if (parsed.username || parsed.password) {
    return "The address can’t contain a username or password.";
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) {
    return isPublicAddress(host)
      ? null
      : "This address is on a private network, so we can’t reach it. Use a public https address.";
  }

  try {
    const resolved = await lookup(host, { all: true });
    if (resolved.length === 0 || !resolved.every(({ address }) => isPublicAddress(address))) {
      return "This address resolves to a private network, so we can’t reach it. Use a public https address.";
    }
    return null;
  } catch {
    return "Could not resolve that hostname. Double-check the address and try again.";
  }
}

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

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) {
    return NextResponse.json({ error: "Name is required" }, { status: 400 });
  }
  // Postgres can't store a NUL character, and no name needs the others.
  if (name.length > 60 || /\p{Cc}/u.test(name)) {
    return NextResponse.json(
      { error: "Name must be plain text, up to 60 characters" },
      { status: 400 }
    );
  }

  const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
  if (!rawUrl) {
    return NextResponse.json({ error: "URL is required" }, { status: 400 });
  }
  if (rawUrl.length > 2048) {
    return NextResponse.json({ error: "This address is too long" }, { status: 400 });
  }

  const urlError = await validateAppUrl(rawUrl);
  if (urlError) {
    return NextResponse.json({ error: urlError }, { status: 400 });
  }

  const timeoutMs = body.timeout_ms === undefined ? 5000 : body.timeout_ms;
  if (
    typeof timeoutMs !== "number" ||
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1000 ||
    timeoutMs > 30_000
  ) {
    return NextResponse.json(
      { error: "Timeout must be between 1 and 30 seconds" },
      { status: 400 }
    );
  }

  const maxConcurrency =
    body.max_concurrency === undefined ? 5 : body.max_concurrency;
  if (
    typeof maxConcurrency !== "number" ||
    !Number.isInteger(maxConcurrency) ||
    maxConcurrency < 1 ||
    maxConcurrency > 20
  ) {
    return NextResponse.json(
      { error: "Events at once must be between 1 and 20" },
      { status: 400 }
    );
  }

  const retryProfile =
    body.retry_profile === undefined ? "standard" : body.retry_profile;
  if (retryProfile !== "standard" && retryProfile !== "demo") {
    return NextResponse.json(
      { error: "Retry profile must be standard or demo" },
      { status: 400 }
    );
  }

  try {
    const app = await db.orm.public.Apps.create({
      name,
      url: rawUrl,
      is_active: true,
      timeout_ms: timeoutMs,
      max_concurrency: maxConcurrency,
      retry_profile: retryProfile,
    });
    return NextResponse.json(app, { status: 201 });
  } catch (error) {
    console.error("[apps] failed to create app:", error);
    return NextResponse.json(
      { error: "Failed to create app" },
      { status: 500 }
    );
  }
}
