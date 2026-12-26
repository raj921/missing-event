import { NextResponse } from "next/server";
import { getSendResults } from "@/lib/data/events";

/** How each app is doing with `?ids=1,2,3`. The Send test events page follows its events with this. */
export async function GET(request: Request) {
  const ids = new URL(request.url).searchParams.get("ids") ?? "";
  if (!/^[1-9]\d{0,17}(,[1-9]\d{0,17}){0,99}$/.test(ids)) {
    return NextResponse.json({ error: "ids must be 1 to 100 event ids" }, { status: 400 });
  }
  try {
    return NextResponse.json(await getSendResults(ids.split(",")));
  } catch (error) {
    console.error("[events] failed to load results:", error);
    return NextResponse.json({ error: "Failed to load results" }, { status: 500 });
  }
}
