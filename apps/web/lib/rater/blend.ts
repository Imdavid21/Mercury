import "server-only";
import { unstable_cache } from "next/cache";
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
import deployments from "@/lib/deployments.testnet.json";
import { classify } from "./classify";
import { iconsFor } from "./icons";
import { readOtherProtocols } from "./others";
import { rate } from "./score";
import { METHODOLOGY_VERSION } from "./types";
import type { CollateralInput, MarketInputs, MarketRating } from "./types";
import { soft } from "@/lib/soft";

// ---------- where markets come from ----------

interface BackstopSource {
  id: string;
  protocol: string;
}

/** Blend backstops on mainnet, from docs.blend.capital/mainnet-deployments. */
export const BLEND_BACKSTOPS: BackstopSource[] = [
  { id: "CAQQR5SWBXKIGZKPBZDH3KM5GQ5GUTPKB7JAFCINLZBC5WXPJKRG3IM7", protocol: "Blend v2" },
  { id: "CCS4AZ5ORM6VLLPJTJUFRNXWBMHOO3L5WHHRPL2ZMILE35ZDMQFHOQMJ", protocol: "Blend v2.1" },
];

/**
 * Pools in Blend's official deployment file (blend-utils mainnet.contracts.json), rated even
 * outside a reward zone. More can be added with MERCURY_EXTRA_POOLS.
 */
const BLEND_LISTED_POOLS = [
  "CAJJZSGMMM3PD7N33TAPHGBUGTB43OC73HVIK2L2G6BNGGGYOSSYBXBD", // FixedV2
  "CCCCIQSDILITHMM7PBSLVDT5MISSY7R26MNZXCX4H7J5JQ5FPIYOGYFS", // YieldBloxV2
  ...(process.env.MERCURY_EXTRA_POOLS ?? "").split(",").map((p) => p.trim()).filter(Boolean),
];

/** Templar's own registry of Precept deployments, the same source DefiLlama reads. */
const PRECEPT_REGISTRY = "https://raw.githubusercontent.com/Templar-Protocol/precept/main/registry/mainnet.jsonl";

type RegistryRow = { kind?: string; network?: string; role?: string; id?: string; status?: string };

async function preceptSources(): Promise<{ backstops: BackstopSource[]; pools: string[] }> {
  const res = await withTimeout(fetch(PRECEPT_REGISTRY, { cache: "no-store" }), 6000);
  if (!res.ok) throw new Error(`Precept registry ${res.status}`);
  const rows: RegistryRow[] = [];
  for (const line of (await res.text()).split("\n")) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line) as RegistryRow;
      if (r.kind === "contract" && r.network !== "testnet" && r.status !== "retired" && r.id) rows.push(r);
    } catch {
      // skip malformed lines
    }
  }
  return {
    backstops: rows.filter((r) => r.role === "backstop").map((r) => ({ id: r.id!, protocol: "Templar Precept" })),
    pools: rows.filter((r) => r.role === "pool").map((r) => r.id!),
  };
}

// ---------- networks ----------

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

export async function mainnet(): Promise<Network> {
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

export function testnet(): Network {
  return {
    rpc: process.env.STELLAR_TESTNET_RPC ?? "https://soroban-testnet.stellar.org",
    passphrase: Networks.TESTNET,
    maxConcurrentRequests: 6,
  };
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

// ---------- reading one market ----------

const MAINNET_USDC = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";

const symbolCache = new Map<string, string>();
async function symbolOf(network: Network, assetId: string) {
  const key = `${network.passphrase}:${assetId}`;
  if (symbolCache.has(key)) return symbolCache.get(key)!;
  try {
    const m = await TokenMetadata.load(network, assetId);
    symbolCache.set(key, m.symbol);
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

/**
 * The pool's USDC reserve. Blend pools list Circle USDC under the backstop's USDC token id; Templar Precept
 * pools hold USDC through a wrapper token, so fall back to a reserve whose symbol is USDC.
 */
async function findUsdcReserve(network: Network, pool: PoolV2, backstopUsdc: string): Promise<string | null> {
  if (pool.reserves.has(backstopUsdc)) return backstopUsdc;
  if (pool.reserves.has(MAINNET_USDC)) return MAINNET_USDC;
  const ids = [...pool.reserves.keys()];
  const symbols = await Promise.all(ids.map((id) => symbolOf(network, id).catch(() => "")));
  const exact = ids.find((_, i) => symbols[i].toUpperCase() === "USDC");
  if (exact) return exact;
  const wrapped = ids.find((_, i) => /^(s|shim|w)?-?usdc$/i.test(symbols[i]));
  return wrapped ?? null;
}

async function loadMarket(
  network: Network,
  networkName: "mainnet" | "testnet",
  backstop: Backstop | null,
  backstopId: string,
  protocol: string,
  poolId: string,
): Promise<MarketRating | null> {
  const pool = await PoolV2.load(network, poolId);
  const usdcId = await findUsdcReserve(network, pool, backstop?.config.usdcTkn ?? MAINNET_USDC);
  if (!usdcId) return null;
  const usdc = pool.reserves.get(usdcId)!;

  const oracle = await pool.loadOracle();
  // A Blend-derived backstop may store its state differently; an unreadable one counts as empty.
  let backstopEst: { totalSpotValue: number; q4wPercentage: number } = { totalSpotValue: 0, q4wPercentage: 0 };
  if (backstop) {
    try {
      const backstopPool = await BackstopPoolV2.load(network, backstopId, poolId);
      backstopEst = BackstopPoolEst.build(backstop.backstopToken, backstopPool.poolBalance);
    } catch {
      // keep the empty estimate
    }
  }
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
    network: networkName,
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

// ---------- reading many markets ----------

export interface Scanned {
  pool: string;
  protocol: string;
  name: string;
  hasUsdc: boolean;
}

export interface Snapshot {
  network: "mainnet" | "testnet";
  markets: MarketRating[];
  scanned: Scanned[];
  errors: { pool: string; error: string }[];
  rpc: string;
  readAt: number;
  /** Token symbol to icon URL, from each issuer's stellar.toml. */
  icons?: Record<string, string>;
}

async function readMarkets(
  networkName: "mainnet" | "testnet",
  network: Network,
  backstopSources: BackstopSource[],
  pools: string[],
  useRewardZones: boolean,
  previous: Snapshot | null,
): Promise<Snapshot> {
  const markets: MarketRating[] = [];
  const errors: Snapshot["errors"] = [];
  const scanned: Scanned[] = [];

  const backstops = new Map<string, { backstop: Backstop | null; protocol: string }>();
  const candidates = new Set<string>(pools);
  for (const b of backstopSources) {
    try {
      const backstop = await retry(() => Backstop.load(network, b.id));
      backstops.set(b.id, { backstop, protocol: b.protocol });
      if (useRewardZones) backstop.config.rewardZone.forEach((p) => candidates.add(p));
    } catch (e) {
      backstops.set(b.id, { backstop: null, protocol: b.protocol });
      errors.push({ pool: b.id, error: `backstop: ${(e as Error).message}` });
    }
  }

  // Two pools at a time: public RPCs throttle bursts.
  const list = [...candidates];
  const results: PromiseSettledResult<MarketRating | null>[] = [];
  for (let i = 0; i < list.length; i += 2) {
    const batch = list.slice(i, i + 2);
    results.push(
      ...(await Promise.allSettled(
        batch.map((p) =>
          retry(async () => {
            const meta = await PoolMetadata.load(network, p);
            const owner = backstops.get(meta.backstop);
            if (!owner) throw new Error(`pool uses an unrecognised backstop ${meta.backstop}`);
            const rating = await loadMarket(network, networkName, owner.backstop, meta.backstop, owner.protocol, p);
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
      const prev = previous?.markets.find((m) => m.id === list[i]);
      if (prev) markets.push(prev);
      errors.push({ pool: list[i], error: (r.reason as Error)?.message ?? String(r.reason) });
    }
  });

  markets.sort(
    (a, b) =>
      b.gradeIndex - a.gradeIndex || b.score - a.score || b.inputs.market.suppliedUsd - a.inputs.market.suppliedUsd,
  );
  return { network: networkName, markets, scanned, errors, rpc: network.rpc, readAt: Math.floor(Date.now() / 1000) };
}

async function readMainnet(previous: Snapshot | null) {
  const network = await mainnet();
  let precept: { backstops: BackstopSource[]; pools: string[] } = { backstops: [], pools: [] };
  const extraErrors: Snapshot["errors"] = [];
  try {
    precept = await preceptSources();
  } catch (e) {
    extraErrors.push({ pool: "precept-registry", error: (e as Error).message });
  }
  const snap = await readMarkets(
    "mainnet",
    network,
    [...BLEND_BACKSTOPS, ...precept.backstops],
    [...BLEND_LISTED_POOLS, ...precept.pools],
    true,
    previous,
  );
  snap.errors.push(...extraErrors);
  try {
    const others = await readOtherProtocols(network.rpc, hashInputs);
    snap.markets.push(...others.markets);
    snap.errors.push(...others.errors);
  } catch (e) {
    snap.errors.push({ pool: "other-protocols", error: (e as Error).message });
  }
  snap.markets.sort(
    (a, b) => b.gradeIndex - a.gradeIndex || b.score - a.score || b.inputs.market.suppliedUsd - a.inputs.market.suppliedUsd,
  );
  try {
    const assets = snap.markets.flatMap((m) => [
      { id: m.inputs.asset, symbol: "USDC" },
      ...m.inputs.collateral.map((c) => ({ id: c.asset, symbol: c.symbol })),
    ]);
    snap.icons = await iconsFor(network.rpc, assets);
  } catch {
    snap.icons = {};
  }
  return snap;
}

type Deployments = { deployed: boolean; contracts: Record<string, string> };

async function readTestnet(previous: Snapshot | null): Promise<Snapshot> {
  const d = deployments as Deployments;
  const backstop = d.contracts["Blend backstop"];
  const pool = d.contracts["Blend pool"];
  if (!d.deployed || !backstop || !pool) {
    return { network: "testnet", markets: [], scanned: [], errors: [], rpc: testnet().rpc, readAt: Math.floor(Date.now() / 1000) };
  }
  return readMarkets("testnet", testnet(), [{ id: backstop, protocol: "Blend v2" }], [pool], false, previous);
}

// ---------- caching ----------

const TTL_MS = 10 * 60 * 1000;
/** A read with failed pools is retried sooner. */
const RETRY_MS = 60 * 1000;

/** Keep markets whose reader failed this round, from the last good read, marked stale, for up to a day. */
function carryOver(fresh: Snapshot, previous: Snapshot | null): Snapshot {
  if (!previous || fresh.errors.length === 0) return fresh;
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

function cacheFor(read: (previous: Snapshot | null) => Promise<Snapshot>) {
  let cached: { at: number; snap: Snapshot } | null = null;
  let inflight: Promise<Snapshot> | null = null;
  return async function get(force = false): Promise<Snapshot> {
    if (!force && cached && Date.now() - cached.at < (cached.snap.errors.length ? RETRY_MS : TTL_MS)) return cached.snap;
    if (!inflight) {
      inflight = read(cached?.snap ?? null)
        .then((snap) => {
          const merged = carryOver(snap, cached?.snap ?? null);
          if (merged.markets.length || !cached) cached = { at: Date.now(), snap: merged };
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
  };
}

/**
 * The mainnet read is shared across server instances through the Next data cache, so every page and every
 * visitor sees the same snapshot. Each instance still keeps its last good markets to cover a failed reader.
 */
const sharedMainnet = unstable_cache(() => readMainnet(null), ["mainnet-snapshot", METHODOLOGY_VERSION], { revalidate: 300 });

/** Ratings for every mainnet USDC market Mercury tracks, refreshed every 10 minutes. */
export const getSnapshot = cacheFor(() => sharedMainnet());

/** Ratings for the testnet pool the vaults lend into. */
export const getTestnetSnapshot = cacheFor(readTestnet);

export async function getMarket(id: string) {
  const [main, test] = await Promise.all([getSnapshot(), getTestnetSnapshot().catch(soft("testnet snapshot"))]);
  const market = main.markets.find((m) => m.id === id) ?? test?.markets.find((m) => m.id === id) ?? null;
  return { market, snap: main };
}
