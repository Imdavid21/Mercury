import { TESTNET } from "@/lib/testnet";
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
import { readControl, readDepth, readOracle } from "./enrich";
import { iconsFor } from "./icons";
import { registryControl } from "./oracles";
import { readOtherProtocols } from "./others";
import { rate } from "./score";
import type { CollateralInput, MarketInputs, MarketRating } from "./types";

// ---------- where markets come from ----------

export interface BackstopSource {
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

type RegistryRow = { kind?: string; network?: string; role?: string; id?: string; status?: string; label?: string };

interface PreceptSources {
  backstops: BackstopSource[];
  pools: string[];
  /** Registry notes for admin accounts, keyed by address. Templar states each smart account's threshold there. */
  adminLabels: Map<string, string>;
}

async function preceptSources(): Promise<PreceptSources> {
  const res = await withTimeout(fetch(PRECEPT_REGISTRY, { next: { revalidate: 60 } }), 6000);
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
    adminLabels: new Map(rows.filter((r) => r.role?.startsWith("admin") && r.label).map((r) => [r.id!, r.label!])),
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

export async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
}

const net = (url: string): Network => ({ rpc: url, passphrase: Networks.PUBLIC, maxConcurrentRequests: 4 });

let live: { at: number; urls: string[] } | null = null;

/**
 * Every public endpoint that answers right now, in order of preference. Reads rotate across them, because each
 * one rate-limits on its own and a full round makes a few hundred calls.
 */
export async function mainnetRpcs(): Promise<string[]> {
  if (live && Date.now() - live.at < 10 * 60_000) return live.urls;
  if (process.env.MERCURY_OFFLINE === "1") throw new Error("Offline mode: live reads are switched off");
  const answers = await Promise.all(
    MAINNET_RPCS.map((url) =>
      withTimeout(new rpc.Server(url).getLatestLedger(), 5000).then(
        () => url,
        () => null,
      ),
    ),
  );
  const urls = answers.filter((u): u is string => !!u);
  if (!urls.length) throw new Error("No mainnet Soroban RPC endpoint answered");
  live = { at: Date.now(), urls };
  return urls;
}

export async function mainnet(): Promise<Network> {
  return net((await mainnetRpcs())[0]);
}

/** Run a read against each endpoint in turn until one answers, starting at `offset` to spread the load. */
export async function tryEach<T>(networks: Network[], offset: number, fn: (network: Network) => Promise<T>): Promise<T> {
  let last: unknown;
  for (let k = 0; k < networks.length; k++) {
    try {
      return await fn(networks[(offset + k) % networks.length]);
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 600 + Math.random() * 400));
    }
  }
  throw last;
}

export function testnet(): Network {
  return {
    rpc: process.env.STELLAR_TESTNET_RPC ?? "https://soroban-testnet.stellar.org",
    passphrase: Networks.TESTNET,
    maxConcurrentRequests: 6,
  };
}

export async function retry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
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
  // This repository deployed the test tokens, so their names are known. A name decides an asset's class and so the
  // grade: a node that fails to answer must not turn a known token into an unknown one.
  if (network.passphrase === Networks.TESTNET) {
    const known = Object.entries(TESTNET.contracts).find(([name, id]) => id === assetId && name.startsWith("Test "));
    if (known) return known[0].slice(5);
  }
  try {
    const m = await retry(() => TokenMetadata.load(network, assetId));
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

export interface MarketHints {
  adminLabels?: Map<string, string>;
}

/** Precept keeps Blend's backstop contract only so a pool can activate. It holds no first-loss capital. */
const NO_INSURANCE = new Set(["Templar Precept"]);
/** Protocols whose own documentation lists no official market yet. Source: Precept docs, official-markets.md. */
const NOT_OFFICIAL = new Set(["Templar Precept"]);

export async function loadMarket(
  network: Network,
  networkName: "mainnet" | "testnet",
  backstop: Backstop | null,
  backstopId: string,
  protocol: string,
  poolId: string,
  hints: MarketHints = {},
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
      // Test tokens are named after what they stand in for: tXLM is rated as XLM would be.
      cls: classify(networkName === "testnet" ? symbol.replace(/^t(?=[A-Z])/, "") : symbol),
      cFactor: reserve.getCollateralFactor(),
      suppliedUsd: reserve.totalSupplyFloat() * priceFloat,
      priceAge: price ? Math.max(0, now - Number(price.timestamp)) : null,
    });
  }

  // What the oracle is made of, who can change the pool, and how much of each priced asset trades.
  const base = protocol.replace(/ testnet$/, "");
  const [oracleRead, control] = await Promise.all([
    readOracle(network.rpc, pool.metadata.oracle),
    hints.adminLabels?.has(pool.metadata.admin)
      ? Promise.resolve(registryControl(pool.metadata.admin, hints.adminLabels.get(pool.metadata.admin)!))
      : readControl(networkName, network.rpc, pool.metadata.admin),
  ]);
  const xlm = collateral.find((c) => c.symbol.toUpperCase() === "XLM");
  const xlmReserve = xlm ? pool.reserves.get(xlm.asset) : undefined;
  const xlmUsd = xlm && xlmReserve && xlmReserve.totalSupplyFloat() > 0 ? xlm.suppliedUsd / xlmReserve.totalSupplyFloat() : 0;
  for (const c of collateral) {
    c.priceSource =
      networkName === "testnet" && oracleRead.info.kind === "unknown"
        ? { kind: "test", label: "Test feed" }
        : oracleRead.source(c.asset);
    const needsDepth = networkName === "mainnet" && c.cFactor > 0 && (c.priceSource.kind === "dex" || c.cls === "rwa" || c.cls === "unknown");
    if (needsDepth) {
      const depth = await readDepth(network.rpc, c.asset, c.symbol, xlmUsd);
      if (depth.classic) c.classic = depth.classic;
      c.dexVolumeUsd = depth.dexVolumeUsd;
    }
  }
  const oracleInfo =
    networkName === "testnet" && oracleRead.info.kind === "unknown" ? { kind: "test" as const, label: "Test oracle" } : oracleRead.info;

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
    backstop: NO_INSURANCE.has(base)
      ? { valueUsd: 0, q4wShare: 0 }
      : { valueUsd: backstopEst.totalSpotValue, q4wShare: backstopEst.q4wPercentage },
    ...(NO_INSURANCE.has(base) ? { hasBackstop: false } : {}),
    ...(NOT_OFFICIAL.has(base) ? { official: false } : {}),
    oracleInfo,
    control: control ?? { kind: "unknown", label: "Not read" },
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
  /** "snapshot" when the live read failed and the committed snapshot is shown instead. */
  source?: "live" | "snapshot";
}

async function readMarkets(
  networkName: "mainnet" | "testnet",
  networks: Network[],
  backstopSources: BackstopSource[],
  pools: string[],
  useRewardZones: boolean,
  previous: Snapshot | null,
  hints: MarketHints = {},
): Promise<Snapshot> {
  const markets: MarketRating[] = [];
  const errors: Snapshot["errors"] = [];
  const scanned: Scanned[] = [];

  const backstops = new Map<string, { backstop: Backstop | null; protocol: string }>();
  const candidates = new Set<string>(pools);
  for (const [n, b] of backstopSources.entries()) {
    try {
      const backstop = await tryEach(networks, n, (network) => retry(() => Backstop.load(network, b.id), 2));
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
        batch.map((p, k) =>
          tryEach(networks, i + k, async (network) => {
            const meta = await PoolMetadata.load(network, p);
            const owner = backstops.get(meta.backstop);
            if (!owner) throw new Error(`pool uses an unrecognised backstop ${meta.backstop}`);
            const rating = await loadMarket(network, networkName, owner.backstop, meta.backstop, owner.protocol, p, hints);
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
  return { network: networkName, markets, scanned, errors, rpc: networks[0].rpc, readAt: Math.floor(Date.now() / 1000) };
}

export async function readMainnet(previous: Snapshot | null) {
  const networks = (await mainnetRpcs()).map(net);
  const network = networks[0];
  let precept: PreceptSources = { backstops: [], pools: [], adminLabels: new Map() };
  const extraErrors: Snapshot["errors"] = [];
  try {
    precept = await preceptSources();
  } catch (e) {
    extraErrors.push({ pool: "precept-registry", error: (e as Error).message });
  }
  const snap = await readMarkets(
    "mainnet",
    networks,
    [...BLEND_BACKSTOPS, ...precept.backstops],
    [...BLEND_LISTED_POOLS, ...precept.pools],
    true,
    previous,
    { adminLabels: precept.adminLabels },
  );
  snap.errors.push(...extraErrors);
  try {
    const others = await readOtherProtocols(networks.map((n) => n.rpc), hashInputs);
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

export async function readTestnet(previous: Snapshot | null): Promise<Snapshot> {
  const d = deployments as Deployments;
  const backstop = d.contracts["Blend backstop"];
  const pool = d.contracts["Blend pool"];
  if (!d.deployed || !backstop || !pool) {
    return { network: "testnet", markets: [], scanned: [], errors: [], rpc: testnet().rpc, readAt: Math.floor(Date.now() / 1000) };
  }
  return readMarkets("testnet", [testnet()], [{ id: backstop, protocol: "Blend v2" }], [pool], false, previous);
}
