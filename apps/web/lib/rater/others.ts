import "server-only";
import { Address } from "@stellar/stellar-sdk";
import { viewOn } from "@/lib/chain/mainnet";
import { rate } from "./score";
import type { MarketInputs, MarketRating } from "./types";

/**
 * Lending protocols outside the Blend family. Contract ids and read methods follow DefiLlama's own adapters
 * (projects/peridot, projects/alula, projects/slender in DefiLlama-Adapters), so the two can be checked against each other.
 */

const USDC = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";
const PERIDOT_USDC_MARKET = "CDW3GDNKLUEPPJLEUVGLJSKGYLB3YYDQBUY7NBHJILGQWNN55AYFHY3F";
const ALULA_MARKETS = [
  { id: "CCA56KMCEEAK2SGMHNU7TYJUO7GP5KSDTTFB6ZS2NQY7VQ3SKWLMTEB4", name: "Alula main market" },
  { id: "CBP76I2FRMUKYKIYYBKN3DH7TSWMFAJF2WTDC7Q2OHQFBIVWP7CAAI5Q", name: "Alula market (retiring)" },
];
const BLNT_POOLS = [
  { id: "CACSQWCMKG45TUHCQ3LXHOB7YEEJH4W376ZHQPXH2IZ3TE4NJHFZMCY7", name: "BLNT Fixed Pool V3" },
  { id: "CAUTPSQDAJEUV5XEU3EXFVYRGDJLEJGVTFJCFZCSPTDCREAMZ573VF4D", name: "BLNT YieldBlent" },
];
const SLENDER_POOL = "CCL2KTHYOVMNNOFDT7PEAHACUBYVFLRH2LYWVQB6IPMHHAVUBC7ZUUC2";
const D7 = 1e7;
const a = (id: string) => new Address(id).toScVal();
const n = (v: unknown) => Number(v ?? 0) / D7;

function base(over: {
  pool: string;
  poolName: string;
  protocol: string;
  supplied: number;
  borrowed: number;
  supplyOnly?: boolean;
  admin?: string;
}): MarketInputs {
  const { supplied, borrowed } = over;
  return {
    pool: over.pool,
    poolName: over.poolName,
    protocol: over.protocol,
    network: "mainnet",
    asset: USDC,
    assetSymbol: "USDC",
    status: 1,
    admin: over.admin ?? "",
    oracle: "",
    readAt: Math.floor(Date.now() / 1000),
    market: {
      supplied,
      borrowed,
      suppliedUsd: supplied,
      borrowedUsd: borrowed,
      utilization: supplied > 0 ? borrowed / supplied : 0,
      maxUtilization: 1,
      supplyApy: 0,
      borrowApy: 0,
    },
    pool_totals: { suppliedUsd: supplied, borrowedUsd: borrowed },
    backstop: { valueUsd: 0, q4wShare: 0 },
    collateral: [],
    hasBackstop: false,
    fullData: false,
    supplyOnly: over.supplyOnly,
  };
}

async function peridot(rpcUrl: string): Promise<MarketInputs> {
  const [cash, borrowed] = await Promise.all([
    viewOn<bigint>(rpcUrl, PERIDOT_USDC_MARKET, "get_available_liquidity"),
    viewOn<bigint>(rpcUrl, PERIDOT_USDC_MARKET, "get_total_borrowed"),
  ]);
  return base({ pool: PERIDOT_USDC_MARKET, poolName: "Peridot USDC", protocol: "Peridot", supplied: n(cash) + n(borrowed), borrowed: n(borrowed), supplyOnly: true });
}

async function alula(rpcUrl: string, market: { id: string; name: string }): Promise<MarketInputs | null> {
  const pools = await viewOn<string[]>(rpcUrl, market.id, "get_all_pools");
  for (const p of pools) {
    const pool = await viewOn<{ token_address: string; total_borrowed: bigint }>(rpcUrl, market.id, "get_pool", [a(p)]);
    if (pool.token_address !== USDC) continue;
    const held = await viewOn<bigint>(rpcUrl, USDC, "balance", [a(market.id)]);
    return base({ pool: market.id, poolName: market.name, protocol: "Alula", supplied: n(held) + n(pool.total_borrowed), borrowed: n(pool.total_borrowed) });
  }
  return null;
}

/** BLNT V3 extends Blend's storage, so its pools are read with direct calls: supply and debt times their 12-decimal rates. */
async function blnt(rpcUrl: string, pool: { id: string; name: string }): Promise<MarketInputs | null> {
  const list = await viewOn<string[]>(rpcUrl, pool.id, "get_reserve_list");
  if (!list.includes(USDC)) return null;
  const r = await viewOn<{ data: { b_rate: bigint; b_supply: bigint; d_rate: bigint; d_supply: bigint } }>(rpcUrl, pool.id, "get_reserve", [a(USDC)]);
  const S12 = 1_000_000_000_000n;
  const supplied = n((BigInt(r.data.b_supply) * BigInt(r.data.b_rate)) / S12);
  const borrowed = n((BigInt(r.data.d_supply) * BigInt(r.data.d_rate)) / S12);
  const m = base({ pool: pool.id, poolName: pool.name, protocol: "BLNT V3", supplied, borrowed });
  return { ...m, hasBackstop: true, backstopRead: false };
}

async function slender(rpcUrl: string): Promise<MarketInputs> {
  const reserve = await viewOn<{ reserve_type: [string, string, string] }>(rpcUrl, SLENDER_POOL, "get_reserve", [a(USDC)]);
  const [, sToken, debtToken] = reserve.reserve_type;
  const [held, debtSupply, coeff] = await Promise.all([
    viewOn<bigint>(rpcUrl, USDC, "balance", [a(sToken)]),
    viewOn<bigint>(rpcUrl, SLENDER_POOL, "token_total_supply", [a(debtToken)]),
    viewOn<bigint>(rpcUrl, SLENDER_POOL, "debt_coeff", [a(USDC)]),
  ]);
  const borrowed = n((BigInt(debtSupply) * BigInt(coeff)) / 1_000_000_000n);
  return base({ pool: SLENDER_POOL, poolName: "Slender USDC", protocol: "Slender", supplied: n(held) + borrowed, borrowed });
}

export async function readOtherProtocols(rpcUrls: string[], hash: (i: MarketInputs) => string) {
  const jobs: { label: string; run: (rpcUrl: string) => Promise<MarketInputs | null> }[] = [
    { label: "peridot", run: (u) => peridot(u) },
    ...ALULA_MARKETS.map((m) => ({ label: `alula ${m.id.slice(0, 5)}`, run: (u: string) => alula(u, m) })),
    { label: "slender", run: (u) => slender(u) },
    ...BLNT_POOLS.map((p) => ({ label: `blnt ${p.id.slice(0, 5)}`, run: (u: string) => blnt(u, p) })),
  ];
  const markets: MarketRating[] = [];
  const errors: { pool: string; error: string }[] = [];
  /** Each protocol starts on a different endpoint and moves to the next when one refuses, so no endpoint takes the whole burst. */
  const rotate = async (job: (typeof jobs)[number], start: number) => {
    let last: unknown;
    for (let k = 0; k < Math.max(2, rpcUrls.length); k++) {
      try {
        return await job.run(rpcUrls[(start + k) % rpcUrls.length]);
      } catch (e) {
        last = e;
        await new Promise((r) => setTimeout(r, 800 + Math.random() * 700));
      }
    }
    throw last;
  };
  const settled = await Promise.allSettled(jobs.map((j, i) => rotate(j, i)));
  settled.forEach((r, i) => {
    if (r.status === "fulfilled") {
      if (r.value && r.value.market.suppliedUsd > 0) markets.push(rate(r.value, hash(r.value)));
    } else errors.push({ pool: jobs[i].label, error: (r.reason as Error)?.message ?? String(r.reason) });
  });
  return { markets, errors };
}
