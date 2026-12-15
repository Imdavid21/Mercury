import "server-only";
import { createHash } from "node:crypto";
import {
  Backstop,
  BackstopPoolEst,
  BackstopPoolV2,
  PoolEstimate,
  PoolMetadata,
  PoolV2,
  TokenMetadata,
  type Network,
} from "@blend-capital/blend-sdk";
import { Networks, rpc } from "@stellar/stellar-sdk";
import { classify } from "./classify";
import { rate } from "./score";
import type { CollateralInput, MarketInputs, MarketRating } from "./types";

/** Blend backstops on mainnet, from docs.blend.capital/mainnet-deployments. */
export const BLEND_BACKSTOPS = [
  { id: "CAQQR5SWBXKIGZKPBZDH3KM5GQ5GUTPKB7JAFCINLZBC5WXPJKRG3IM7", protocol: "Blend v2" },
  { id: "CCS4AZ5ORM6VLLPJTJUFRNXWBMHOO3L5WHHRPL2ZMILE35ZDMQFHOQMJ", protocol: "Blend v2.1" },
] as const;

/** Public mainnet Soroban RPC endpoints that need no key, tried in order. */
const MAINNET_RPCS = [
  process.env.STELLAR_MAINNET_RPC,
  "https://soroban-rpc.mainnet.stellar.gateway.fm",
  "https://mainnet.sorobanrpc.com",
  "https://stellar-soroban-public.nodies.app",
  "https://rpc.lightsail.network/",
].filter(Boolean) as string[];

let chosenRpc: string | null = null;

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
}

async function mainnet(): Promise<Network> {
  if (chosenRpc) return { rpc: chosenRpc, passphrase: Networks.PUBLIC, maxConcurrentRequests: 6 };
  for (const url of MAINNET_RPCS) {
    try {
      await withTimeout(new rpc.Server(url).getLatestLedger(), 6000);
      chosenRpc = url;
      return { rpc: url, passphrase: Networks.PUBLIC, maxConcurrentRequests: 6 };
    } catch {
      // try the next endpoint
    }
  }
  throw new Error("No mainnet Soroban RPC endpoint answered");
}

async function retry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 400 * (i + 1) + Math.random() * 300));
    }
  }
  throw last;
}

const symbolCache = new Map<string, string>();
async function symbolOf(network: Network, assetId: string) {
  if (symbolCache.has(assetId)) return symbolCache.get(assetId)!;
  try {
    const m = await TokenMetadata.load(network, assetId);
    symbolCache.set(assetId, m.symbol);
    return m.symbol;
  } catch {
    return `${assetId.slice(0, 4)}…${assetId.slice(-4)}`;
  }
}

export function hashInputs(inputs: MarketInputs) {
  const canonical = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(canonical)
      : v && typeof v === "object"
        ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, canonical((v as Record<string, unknown>)[k])]))
        : v;
  return createHash("sha256").update(JSON.stringify(canonical(inputs))).digest("hex");
}

async function loadMarket(
  network: Network,
  backstop: Backstop,
  protocol: string,
  poolId: string,
): Promise<MarketRating | null> {
  const usdcId = backstop.config.usdcTkn;
  const pool = await PoolV2.load(network, poolId);
  const usdc = pool.reserves.get(usdcId);
  if (!usdc) return null;

  const [oracle, backstopPool] = await Promise.all([
    pool.loadOracle(),
    BackstopPoolV2.load(network, backstop.id, poolId),
  ]);
  const backstopEst = BackstopPoolEst.build(backstop.backstopToken, backstopPool.poolBalance);
  const totals = PoolEstimate.build(pool.reserves, oracle);
  const now = Math.floor(Date.now() / 1000);

  const collateral: CollateralInput[] = [];
  for (const [assetId, reserve] of pool.reserves) {
    const symbol = await symbolOf(network, assetId);
    const price = oracle.prices.get(assetId);
    const priceFloat = oracle.getPriceFloat(assetId) ?? 0;
    collateral.push({
      asset: assetId,
      symbol,
      cls: classify(symbol),
      cFactor: reserve.getCollateralFactor(),
      suppliedUsd: reserve.totalSupplyFloat() * priceFloat,
      priceAge: price ? Math.max(0, now - Number(price.timestamp)) : null,
    });
  }

  const usdcPrice = oracle.getPriceFloat(usdcId) ?? 1;
  const inputs: MarketInputs = {
    pool: poolId,
    poolName: pool.metadata.name,
    protocol,
    asset: usdcId,
    assetSymbol: "USDC",
    status: pool.metadata.status,
    admin: pool.metadata.admin,
    oracle: pool.metadata.oracle,
    readAt: now,
    market: {
      supplied: usdc.totalSupplyFloat(),
      borrowed: usdc.totalLiabilitiesFloat(),
      suppliedUsd: usdc.totalSupplyFloat() * usdcPrice,
      borrowedUsd: usdc.totalLiabilitiesFloat() * usdcPrice,
      utilization: usdc.getUtilizationFloat(),
      maxUtilization: usdc.config.max_util / 1e7,
      supplyApy: usdc.estSupplyApy,
      borrowApy: usdc.estBorrowApy,
    },
    pool_totals: { suppliedUsd: totals.totalSupply, borrowedUsd: totals.totalBorrowed },
    backstop: { valueUsd: backstopEst.totalSpotValue, q4wShare: backstopEst.q4wPercentage },
    collateral,
  };
  return rate(inputs, hashInputs(inputs));
}

export interface Scanned {
  pool: string;
  protocol: string;
  name: string;
  hasUsdc: boolean;
}

export interface Snapshot {
  markets: MarketRating[];
  scanned: Scanned[];
  errors: { pool: string; error: string }[];
  rpc: string;
  readAt: number;
}

/**
 * Pools listed in Blend's official deployment file (blend-utils mainnet.contracts.json),
 * rated even when they sit outside a reward zone. More can be added with MERCURY_EXTRA_POOLS.
 */
const KNOWN_POOLS = [
  "CAJJZSGMMM3PD7N33TAPHGBUGTB43OC73HVIK2L2G6BNGGGYOSSYBXBD", // FixedV2
  "CCCCIQSDILITHMM7PBSLVDT5MISSY7R26MNZXCX4H7J5JQ5FPIYOGYFS", // YieldBloxV2
  ...(process.env.MERCURY_EXTRA_POOLS ?? "").split(",").map((p) => p.trim()).filter(Boolean),
];

async function readAll(): Promise<Snapshot> {
  const network = await mainnet();
  const markets: MarketRating[] = [];
  const errors: Snapshot["errors"] = [];
  const scanned: Scanned[] = [];

  // Load both backstops and gather candidate pools.
  const backstops = new Map<string, { backstop: Backstop; protocol: string }>();
  const candidates = new Set<string>(KNOWN_POOLS);
  for (const b of BLEND_BACKSTOPS) {
    try {
      const backstop = await Backstop.load(network, b.id);
      backstops.set(b.id, { backstop, protocol: b.protocol });
      backstop.config.rewardZone.forEach((p) => candidates.add(p));
    } catch (e) {
      errors.push({ pool: b.id, error: `backstop: ${(e as Error).message}` });
    }
  }

  const pools = [...candidates];
  // Two pools at a time: public RPCs throttle bursts.
  const results: PromiseSettledResult<MarketRating | null>[] = [];
  for (let i = 0; i < pools.length; i += 2) {
    const batch = pools.slice(i, i + 2);
    results.push(
      ...(await Promise.allSettled(
        batch.map((p) =>
          retry(async () => {
            const meta = await PoolMetadata.load(network, p);
            const owner = backstops.get(meta.backstop);
            if (!owner) throw new Error(`pool uses an unrecognised backstop ${meta.backstop}`);
            const rating = await loadMarket(network, owner.backstop, owner.protocol, p);
            scanned.push({ pool: p, protocol: owner.protocol, name: meta.name, hasUsdc: !!rating });
            return rating;
          }),
        ),
      )),
    );
  }
  results.forEach((r, i) => {
    if (r.status === "fulfilled") {
      if (r.value) markets.push(r.value);
    } else {
      // Keep the last good rating rather than dropping the market.
      const previous = cached?.snap.markets.find((m) => m.id === pools[i]);
      if (previous) markets.push(previous);
      errors.push({ pool: pools[i], error: (r.reason as Error)?.message ?? String(r.reason) });
    }
  });

  markets.sort((a, b) => b.gradeIndex - a.gradeIndex || b.score - a.score || b.inputs.market.suppliedUsd - a.inputs.market.suppliedUsd);
  return { markets, scanned, errors, rpc: network.rpc, readAt: Math.floor(Date.now() / 1000) };
}

const TTL_MS = 10 * 60 * 1000;
/** A read with failed pools is retried sooner. */
const RETRY_MS = 60 * 1000;
let cached: { at: number; snap: Snapshot } | null = null;
let inflight: Promise<Snapshot> | null = null;

/** Ratings for every USDC market in Blend's reward zones, refreshed every 10 minutes. */
export async function getSnapshot(): Promise<Snapshot> {
  if (cached && Date.now() - cached.at < (cached.snap.errors.length ? RETRY_MS : TTL_MS)) return cached.snap;
  if (!inflight) {
    inflight = readAll()
      .then((snap) => {
        if (snap.markets.length || !cached) cached = { at: Date.now(), snap };
        return cached.snap;
      })
      .catch((e) => {
        if (cached) return cached.snap;
        throw e;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

export async function getMarket(id: string) {
  const snap = await getSnapshot();
  return { market: snap.markets.find((m) => m.id === id) ?? null, snap };
}
