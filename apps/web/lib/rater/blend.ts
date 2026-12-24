import "server-only";
import { unstable_cache } from "next/cache";
import committed from "@/lib/snapshot.mainnet.json";
import { soft } from "@/lib/soft";
import { readMainnet, readTestnet, type Snapshot } from "./read";
import { rate } from "./score";
import { METHODOLOGY_VERSION, type MarketInputs } from "./types";

export { BLEND_BACKSTOPS, hashInputs, loadMarket, mainnet, readMainnet, readTestnet, retry, testnet } from "./read";
export type { Scanned, Snapshot } from "./read";

const TTL_MS = 10 * 60 * 1000;
/** A read with failed pools is retried sooner. */
const RETRY_MS = 60 * 1000;

// ---------- the committed snapshot ----------

interface Committed {
  /** Unix seconds when CI last read mainnet. 0 until the first run. */
  generatedAt: number;
  rpc: string;
  markets: { inputs: MarketInputs; inputsHash: string }[];
  scanned: Snapshot["scanned"];
  icons: Record<string, string>;
}

/**
 * Inputs CI read from mainnet and committed with the code (see scripts/snapshot.ts). When no RPC endpoint
 * answers, pages are built from these instead of going blank, and say so. Grades are recomputed from the
 * stored inputs, so they always follow the scoring code in this checkout.
 */
export function committedSnapshot(): Snapshot | null {
  const c = committed as unknown as Committed;
  if (!c.generatedAt || !c.markets?.length) return null;
  const markets = c.markets
    .map((m) => rate(m.inputs, m.inputsHash))
    .sort((a, b) => b.gradeIndex - a.gradeIndex || b.score - a.score || b.inputs.market.suppliedUsd - a.inputs.market.suppliedUsd);
  return {
    network: "mainnet",
    markets,
    scanned: c.scanned ?? [],
    errors: [],
    rpc: c.rpc,
    readAt: c.generatedAt,
    icons: c.icons ?? {},
    source: "snapshot",
  };
}

// ---------- caching ----------

/** Keep markets whose reader failed this round, from the last good read, marked stale, for up to a day. */
function carryOver(fresh: Snapshot, previous: Snapshot | null): Snapshot {
  if (!previous || fresh.errors.length === 0 || previous.source === "snapshot") return fresh;
  const have = new Set(fresh.markets.map((m) => m.id));
  const day = Math.floor(Date.now() / 1000) - 86_400;
  const kept = previous.markets
    .filter((m) => !have.has(m.id) && m.inputs.readAt > day)
    .map((m) => ({ ...m, stale: true as const }));
  if (!kept.length) return fresh;
  const markets = [...fresh.markets, ...kept].sort(
    (x, y) => y.gradeIndex - x.gradeIndex || y.score - x.score || y.inputs.market.suppliedUsd - x.inputs.market.suppliedUsd,
  );
  return { ...fresh, markets };
}

function cacheFor(read: (previous: Snapshot | null) => Promise<Snapshot>, fallback: () => Snapshot | null = () => null) {
  let cached: { at: number; snap: Snapshot } | null = null;
  let inflight: Promise<Snapshot> | null = null;
  const ttl = (snap: Snapshot) => (snap.errors.length || snap.source === "snapshot" ? RETRY_MS : TTL_MS);
  return async function get(force = false): Promise<Snapshot> {
    if (!force && cached && Date.now() - cached.at < ttl(cached.snap)) return cached.snap;
    if (!inflight) {
      const live = cached?.snap.source === "snapshot" ? null : (cached?.snap ?? null);
      inflight = read(live)
        .then((snap) => {
          const merged = carryOver({ ...snap, source: "live" }, live);
          if (merged.markets.length) cached = { at: Date.now(), snap: merged };
          else if (!cached) cached = { at: Date.now(), snap: fallback() ?? merged };
          return cached.snap;
        })
        .catch((e) => {
          if (cached) return cached.snap;
          const stored = fallback();
          if (!stored) throw e;
          cached = { at: Date.now(), snap: stored };
          return stored;
        })
        .finally(() => {
          inflight = null;
        });
    }
    return inflight;
  };
}

/**
 * The mainnet read is shared across server instances through the Next data cache, so every page and every
 * visitor sees the same snapshot. Each instance still keeps its last good markets to cover a failed reader.
 */
const sharedMainnet = unstable_cache(() => readMainnet(null), ["mainnet-snapshot", METHODOLOGY_VERSION], { revalidate: 300 });

/** Ratings for every mainnet USDC market Mercury tracks, refreshed every 10 minutes. */
export const getSnapshot = cacheFor(() => sharedMainnet(), committedSnapshot);

/** Ratings for the testnet pool the vaults lend into. */
export const getTestnetSnapshot = cacheFor(readTestnet);

export async function getMarket(id: string) {
  const [main, test] = await Promise.all([getSnapshot(), getTestnetSnapshot().catch(soft("testnet snapshot"))]);
  const market = main.markets.find((m) => m.id === id) ?? test?.markets.find((m) => m.id === id) ?? null;
  return { market, snap: main };
}
