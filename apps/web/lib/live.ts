import "server-only";
import { unstable_cache } from "next/cache";
import { getSnapshot } from "./rater/blend";
import type { MarketRating } from "./rater/types";
import { isOpen, readRoutes, type Routes } from "./routes";
import { soft } from "./soft";

const shared = unstable_cache(async () => readRoutes((await getSnapshot()).markets), ["live-routes-v1"], { revalidate: 300 });

/** The current mainnet read, and which of its markets take a deposit right now. `routes` is null when nothing could be checked. */
export async function getLive() {
  const snap = await getSnapshot();
  const routes: Routes | null = snap.source === "snapshot" ? null : await shared().catch(soft("live routes"));
  const ready = (m: MarketRating) => routes?.probes[m.id]?.ready === true;
  // Without a check, fall back to the pools' own status flags. The page then offers no deposit button.
  const markets = snap.markets.filter((m) => (routes ? ready(m) : isOpen(m.inputs) && m.inputs.market.suppliedUsd >= 100));
  return { snap, routes, markets, ready };
}
