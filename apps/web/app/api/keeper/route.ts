import { NextResponse } from "next/server";
import { getHistory } from "@/lib/history";
import { status } from "@/lib/keeper/run";

export const dynamic = "force-dynamic";

/** Keeper status. The last round's time comes from the ratings contract, so it is right on every server instance. */
export async function GET() {
  const s = status();
  const h = await getHistory();
  return NextResponse.json({ ...s, lastRoundAt: h.latest });
}
