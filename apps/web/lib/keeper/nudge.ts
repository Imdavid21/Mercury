import "server-only";
import { after } from "next/server";
import { run } from "./run";
import { soft } from "@/lib/soft";

const STALE_SECONDS = 35 * 60;

/**
 * GitHub runs scheduled workflows late or not at all on quiet repos, so traffic keeps the keeper on time as well:
 * when a page sees the last onchain round is over 35 minutes old, it starts one after the response is sent.
 * run() refuses to start within five minutes of the last round, so concurrent visitors cannot pile up rounds.
 */
export function nudgeKeeper(latest: number | null) {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (latest !== null && Date.now() / 1000 - latest < STALE_SECONDS) return;
  after(async () => {
    await run().catch(soft("keeper nudge"));
  });
}
