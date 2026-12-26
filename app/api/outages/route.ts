import { NextResponse } from "next/server";
import { getOutageReports } from "@/lib/data/outages";

// Without this, Next.js would build the answer once and never look again.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await getOutageReports());
  } catch (error) {
    console.error("[outages] failed to build reports:", error);
    return NextResponse.json({ error: "Failed to load outages" }, { status: 500 });
  }
}
