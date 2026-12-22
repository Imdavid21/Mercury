import { NextResponse } from "next/server";
import { getHistory } from "@/lib/history";
import { run } from "@/lib/keeper/run";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** A round is due when the last one published onchain is this old. The scheduler calls every 30 minutes. */
const DUE_SECONDS = 25 * 60;

/**
 * Starts a keeper round only when one is due. Anyone may call it, but a caller can never add rounds:
 * the timing comes from the ratings contract, not from the request, and every move a round makes is
 * checked by the vault contracts. So no secret has to be shared between the scheduler and the site.
 */
async function handle() {
  const { latest } = await getHistory();
  const age = latest === null ? null : Math.floor(Date.now() / 1000 - latest);
  if (age !== null && age < DUE_SECONDS) {
    return NextResponse.json({ skipped: "not due", lastRoundAt: latest, dueInSeconds: DUE_SECONDS - age });
  }
  const result = await run();
  return NextResponse.json({ ...result, lastRoundAt: latest }, { status: result.error ? 500 : 200 });
}

export const GET = handle;
export const POST = handle;
