import { NextResponse } from "next/server";
import { lastRoundAt } from "@/lib/keeper/last";
import { status } from "@/lib/keeper/run";

export const dynamic = "force-dynamic";

/** Keeper status. The last round's time is read from the ratings contract on every request, never from a cache. */
export async function GET() {
  const latest = await lastRoundAt();
  return NextResponse.json({
    ...status(),
    lastRoundAt: latest,
    ageSeconds: latest === null ? null : Math.max(0, Math.floor(Date.now() / 1000) - latest),
  });
}
