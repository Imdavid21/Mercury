import { rate } from "./score";
import { GRADES, type Grade, type MarketInputs } from "./types";

/**
 * The YieldBlox pool as it stood on 21 Feb 2026, the day before it lost about $10.97M.
 *
 * Mercury did not exist then, so this is a reconstruction, not a reading. The three inputs the thin-market
 * rule uses are on the public record. Everything else about the pool that day is not, so `UNKNOWN` lists the
 * values filled with a neutral guess, and replay.test.ts sweeps them to show the result does not depend on them.
 */

export const YIELDBLOX_POOL = "CCCCIQSDILITHMM7PBSLVDT5MISSY7R26MNZXCX4H7J5JQ5FPIYOGYFS";
const USTRY = "CBLV4ATSIWU67CFSQU2NVRKINQIKUZ2ODSZBUJTJ43VJVRSBTZYOPNUR";
const REFLECTOR_DEX = "CALI2BYU2JE6WVRUFYTS6MSBNEHGJ35P4AVCZYF3B6QOE3QKOB2PLE6M";

export interface ReplayFact {
  label: string;
  value: string;
  source: string;
  url: string;
}

/** What the rule needs, with where each comes from. */
export const YIELDBLOX_FACTS: ReplayFact[] = [
  {
    label: "USTRY was accepted as collateral",
    value: "The attacker deposited USTRY and borrowed 61,249,278 XLM and 1,000,196 USDC against it.",
    source: "Blockaid",
    url: "https://blockaid.io/blog/73-quarantined-how-blockaid-and-stellar-validators-contained-a-10m-price-manipulation-attack",
  },
  {
    label: "Its price came from Stellar DEX trades",
    value: "The pool's oracle still routes USTRY to Reflector's Stellar DEX feed today. Mercury reads that from the oracle contract on every round.",
    source: "Onchain, oracle CD74…MXXR",
    url: "https://stellar.expert/explorer/public/contract/CD74A3C54EKUVEGUC6WNTUPOTHB624WFKXN3IYTFJGX3EHXDXHCYMXXR",
  },
  {
    label: "Almost none of it traded there",
    value: "Under $1 an hour in the USTRY/USDC market, with fewer than five USTRY on offer.",
    source: "Rekt",
    url: "https://rekt.news/yieldblox-rekt",
  },
];

/** Inputs no public source gives for that day. */
export const UNKNOWN = ["Exact collateral factor of USTRY", "Pool utilization", "Backstop size", "USTRY already supplied by other users"];

export function yieldbloxBefore(over: Partial<MarketInputs> = {}): MarketInputs {
  const xlmUsd = 0.163; // $10.97M lost = 1,000,196 USDC + 61,249,278 XLM
  return {
    pool: YIELDBLOX_POOL,
    poolName: "YieldBlox",
    protocol: "Blend v2",
    network: "mainnet",
    asset: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75",
    assetSymbol: "USDC",
    status: 1,
    admin: "CANSYFVMIP7JVYEZQ463Y2I2VLEVNLDJJ4QNZTDBGLOOGKURPTW4A6FQ",
    oracle: "CD74A3C54EKUVEGUC6WNTUPOTHB624WFKXN3IYTFJGX3EHXDXHCYMXXR",
    readAt: Date.parse("2026-02-21T12:00:00Z") / 1000,
    market: {
      supplied: 2_000_000,
      borrowed: 1_000_000,
      suppliedUsd: 2_000_000,
      borrowedUsd: 1_000_000,
      utilization: 0.5,
      maxUtilization: 0.95,
      supplyApy: 0.05,
      borrowApy: 0.09,
    },
    pool_totals: { suppliedUsd: 14_000_000, borrowedUsd: 3_000_000 },
    backstop: { valueUsd: 600_000, q4wShare: 0 },
    oracleInfo: { kind: "blend-aggregator", label: "Blend oracle aggregator", maxAge: 900 },
    control: { kind: "dao", label: "DAO vote, 2 day timelock", timelock: 172_800 },
    collateral: [
      {
        asset: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75",
        symbol: "USDC",
        cls: "stable",
        cFactor: 0.95,
        suppliedUsd: 2_000_000,
        priceAge: 0,
        priceSource: { kind: "fixed", label: "Fixed at 1.00 by the pool's oracle" },
      },
      {
        asset: "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA",
        symbol: "XLM",
        cls: "major",
        cFactor: 0.75,
        suppliedUsd: 61_249_278 * xlmUsd,
        priceAge: 300,
        priceSource: { kind: "dex", label: "Reflector, Stellar DEX feed", feed: REFLECTOR_DEX, maxDev: 0 },
      },
      {
        asset: USTRY,
        symbol: "USTRY",
        cls: "rwa",
        cFactor: 0.9,
        suppliedUsd: 0,
        priceAge: 300,
        priceSource: { kind: "dex", label: "Reflector, Stellar DEX feed", feed: REFLECTOR_DEX, maxDev: 10 },
        classic: "USTRY:GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC",
        // "Under $1 an hour" is at most $24 a day.
        dexVolumeUsd: 24,
      },
    ],
    ...over,
  };
}

/** Values tried for each input the public record leaves out. */
export const SWEEP = {
  cFactor: [0.5, 0.75, 0.9, 0.95],
  utilization: [0.1, 0.5, 0.9],
  backstopUsd: [0, 100_000, 5_000_000],
  ustrySuppliedUsd: [0, 13_000, 500_000],
};

export interface SweepResult {
  cases: number;
  /** Lowest and highest grade with the thin-market rule applied. */
  withRule: [Grade, Grade];
  /** The same pools with USTRY priced from an exchange feed, so the rule has nothing to object to. */
  without: [Grade, Grade];
}

/**
 * Grades the pool under every combination of the unknown inputs, once as it was and once with USTRY priced from
 * an exchange feed. The page and the test both read this, so what the page claims is what the test checks.
 */
export function replaySweep(): SweepResult {
  const span = (grades: Grade[]): [Grade, Grade] => {
    const idx = grades.map((g) => GRADES.indexOf(g));
    return [GRADES[Math.min(...idx)], GRADES[Math.max(...idx)]];
  };
  const withRule: Grade[] = [];
  const without: Grade[] = [];
  for (const cFactor of SWEEP.cFactor)
    for (const utilization of SWEEP.utilization)
      for (const backstopUsd of SWEEP.backstopUsd)
        for (const supplied of SWEEP.ustrySuppliedUsd)
          for (const rule of [true, false]) {
            const pool = yieldbloxBefore({ backstop: { valueUsd: backstopUsd, q4wShare: 0 } });
            pool.market.utilization = utilization;
            pool.market.borrowedUsd = pool.market.suppliedUsd * utilization;
            const ustry = pool.collateral.find((c) => c.symbol === "USTRY")!;
            ustry.cFactor = cFactor;
            ustry.suppliedUsd = supplied;
            if (!rule) ustry.priceSource = { kind: "exchanges", label: "Reflector, exchange feed" };
            (rule ? withRule : without).push(rate(pool).grade);
          }
  return { cases: withRule.length, withRule: span(withRule), without: span(without) };
}

