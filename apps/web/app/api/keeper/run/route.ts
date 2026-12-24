import { NextResponse } from "next/server";
import { lastRoundAt } from "@/lib/keeper/last";
import { run } from "@/lib/keeper/run";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** A round is due when the last one published onchain is this old. The schedulers call every 30 minutes. */
const DUE_SECONDS = 25 * 60;

/**
 * Starts a keeper round only when one is due. Anyone may call it, but a caller can never add rounds:
 * the timing comes from the ratings contract, not from the request, and every move a round makes is
 * checked by the vault contracts. So no secret has to be shared between a scheduler and the site.
 */
async function handle() {
  const before = await lastRoundAt();
  const age = before === null ? null : Math.floor(Date.now() / 1000 - before);
  if (age !== null && age < DUE_SECONDS) {
    return NextResponse.json({ skipped: "not due", lastRoundAt: before, dueInSeconds: DUE_SECONDS - age });
  }
  const result = await run();
  // Report what the chain says after the round, so a caller checks the round against its own result.
  const after = result.error || result.skipped ? before : ((await lastRoundAt()) ?? before);
  return NextResponse.json({ ...result, lastRoundAt: after }, { status: result.error ? 500 : 200 });
}

export const GET = handle;
export const POST = handle;
