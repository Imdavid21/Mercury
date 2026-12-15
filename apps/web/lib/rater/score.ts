import {
  GRADES,
  METHODOLOGY_VERSION,
  type AssetClass,
  type Cap,
  type CollateralInput,
  type FactorResult,
  type Grade,
  type MarketInputs,
  type MarketRating,
} from "./types";

export const WEIGHTS = {
  oracle: 25,
  collateral: 20,
  backstop: 20,
  liquidity: 15,
  protocol: 10,
  concentration: 10,
} as const;

const GRADE_FLOOR: Record<Grade, number> = {
  AAA: 90,
  AA: 80,
  A: 70,
  BBB: 60,
  BB: 50,
  B: 40,
  CCC: 0,
  D: 0,
};

const GRADE_CEILING: Record<Grade, number> = {
  AAA: 100,
  AA: 89,
  A: 79,
  BBB: 69,
  BB: 59,
  B: 49,
  CCC: 39,
  D: 0,
};

const CLASS_BASE: Record<AssetClass, number> = {
  stable: 95,
  fx: 80,
  major: 78,
  rwa: 65,
  governance: 45,
  unknown: 30,
};

/** Collateral factor above which each class starts losing points. */
const CLASS_SAFE_CF: Record<AssetClass, number> = {
  stable: 0.95,
  fx: 0.85,
  major: 0.8,
  rwa: 0.85,
  governance: 0.55,
  unknown: 0.5,
};

/** How hard each class is to price reliably onchain. 1 is easiest. */
const PRICING_EASE: Record<AssetClass, number> = {
  stable: 1,
  major: 1,
  fx: 0.95,
  rwa: 0.85,
  governance: 0.85,
  unknown: 0.7,
};

export const STALE_PRICE_SECONDS = 24 * 3600;
export const MIN_BACKSTOP_COVER = 0.05;
/** Below this much USDC supplied, a market is too thin for its other numbers to mean much. */
export const MIN_MARKET_USD = 250_000;

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
const pct = (n: number, digits = 1) => `${(n * 100).toFixed(digits)}%`;
export const usd = (n: number) =>
  n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`;
const age = (s: number | null) =>
  s === null ? "unpriced" : s < 120 ? `${Math.round(s)}s` : s < 7200 ? `${Math.round(s / 60)}m` : `${(s / 3600).toFixed(1)}h`;

export function gradeFromScore(score: number): Grade {
  for (const g of ["AAA", "AA", "A", "BBB", "BB", "B"] as Grade[]) {
    if (score >= GRADE_FLOOR[g]) return g;
  }
  return "CCC";
}

export const gradeIndex = (g: Grade) => GRADES.indexOf(g);

/** Collateral that can back a loan: enabled as collateral and actually supplied. */
export function activeCollateral(c: CollateralInput[]) {
  return c.filter((x) => x.cFactor > 0 && x.suppliedUsd > 0);
}

function borrowingPower(c: CollateralInput) {
  return c.suppliedUsd * c.cFactor;
}

export function priceAgeScore(seconds: number | null): number {
  if (seconds === null) return 0;
  if (seconds <= 900) return 100;
  if (seconds <= 3600) return 80;
  if (seconds <= 4 * 3600) return 55;
  if (seconds <= STALE_PRICE_SECONDS) return 25;
  return 5;
}

function weighted(items: { w: number; v: number }[], empty: number) {
  const total = items.reduce((a, b) => a + b.w, 0);
  if (total <= 0) return empty;
  return items.reduce((a, b) => a + b.w * b.v, 0) / total;
}

export function oracleFactor(i: MarketInputs): FactorResult {
  const col = activeCollateral(i.collateral);
  const score = weighted(
    col.map((c) => ({ w: borrowingPower(c), v: priceAgeScore(c.priceAge) * PRICING_EASE[c.cls] })),
    100,
  );
  const oldest = col.reduce<number | null>(
    (a, c) => (c.priceAge === null ? a : a === null ? c.priceAge : Math.max(a, c.priceAge)),
    null,
  );
  const unpriced = col.filter((c) => c.priceAge === null).length;
  return {
    key: "oracle",
    name: "Oracle integrity",
    weight: WEIGHTS.oracle,
    score: clamp(score),
    measured: true,
    lines: [
      { label: "Pool oracle", value: short(i.oracle) },
      { label: "Collateral assets priced", value: `${col.length - unpriced} of ${col.length}` },
      { label: "Oldest collateral price", value: age(oldest) },
    ],
    note:
      "Scores how fresh the pool's collateral prices are, weighted by borrowing power, and discounts assets that are hard to price from thin markets. Cross-feed deviation is added when Price Guard goes live on mainnet.",
  };
}

export function collateralFactor(i: MarketInputs): FactorResult {
  const col = activeCollateral(i.collateral);
  const score = weighted(
    col.map((c) => ({
      w: borrowingPower(c),
      v: clamp(CLASS_BASE[c.cls] - Math.max(0, c.cFactor - CLASS_SAFE_CF[c.cls]) * 200),
    })),
    100,
  );
  const total = col.reduce((a, c) => a + borrowingPower(c), 0);
  const mix = (cls: AssetClass[]) =>
    total > 0 ? col.filter((c) => cls.includes(c.cls)).reduce((a, c) => a + borrowingPower(c), 0) / total : 0;
  return {
    key: "collateral",
    name: "Collateral quality",
    weight: WEIGHTS.collateral,
    score: clamp(score),
    measured: true,
    lines: [
      { label: "Collateral assets", value: col.length ? col.map((c) => c.symbol).join(", ") : "none" },
      { label: "Stablecoin share of borrowing power", value: pct(mix(["stable", "fx"]), 0) },
      { label: "RWA, governance and unknown share", value: pct(mix(["rwa", "governance", "unknown"]), 0) },
    ],
    note: "Each collateral asset scores by class, minus points when its collateral factor is aggressive for that class. Weighted by borrowing power.",
  };
}

export function backstopCover(i: MarketInputs) {
  const effective = i.backstop.valueUsd * (1 - i.backstop.q4wShare);
  if (i.pool_totals.borrowedUsd <= 1) return Infinity;
  return effective / i.pool_totals.borrowedUsd;
}

export function backstopFactor(i: MarketInputs): FactorResult {
  const cover = backstopCover(i);
  const score = cover === Infinity ? 100 : clamp((cover / 0.25) * 100);
  return {
    key: "backstop",
    name: "Backstop coverage",
    weight: WEIGHTS.backstop,
    score,
    measured: true,
    lines: [
      { label: "Backstop value", value: usd(i.backstop.valueUsd) },
      { label: "Queued to withdraw", value: pct(i.backstop.q4wShare) },
      { label: "Pool borrowed", value: usd(i.pool_totals.borrowedUsd) },
      { label: "Cover after queued withdrawals", value: cover === Infinity ? "no borrowing" : pct(cover) },
    ],
    note: "Backstop value net of queued withdrawals, against everything borrowed from the pool. 25% cover or more scores 100.",
  };
}

export function liquidityFactor(i: MarketInputs): FactorResult {
  const u = i.market.utilization;
  let score = u <= 0.7 ? 100 : u >= 0.95 ? 15 : 100 - ((u - 0.7) / 0.25) * 85;
  const available = Math.max(0, i.market.suppliedUsd - i.market.borrowedUsd);
  if (available < 10_000) score -= 30;
  else if (available < 100_000) score -= 10;
  return {
    key: "liquidity",
    name: "Liquidity",
    weight: WEIGHTS.liquidity,
    score: clamp(score),
    measured: true,
    lines: [
      { label: "Utilization", value: pct(u) },
      { label: "Max utilization", value: pct(i.market.maxUtilization, 0) },
      { label: "Withdrawable now", value: usd(available) },
    ],
    note: "Full marks up to 70% utilization, falling to 15 at 95%. Small withdrawable balances lose points.",
  };
}

export function statusLabel(status: number) {
  if (status === 0 || status === 1) return "Active";
  if (status === 2 || status === 3) return "On ice";
  if (status === 4 || status === 5) return "Frozen";
  if (status === 6) return "Setup";
  return `Status ${status}`;
}

export function protocolFactor(i: MarketInputs): FactorResult {
  let score = 80;
  const s = statusLabel(i.status);
  if (s === "On ice") score -= 35;
  if (s === "Frozen" || s === "Setup") score = 0;
  const singleKey = i.admin.startsWith("G");
  if (singleKey) score -= 10;
  return {
    key: "protocol",
    name: "Protocol and admin",
    weight: WEIGHTS.protocol,
    score: clamp(score),
    measured: true,
    lines: [
      { label: "Protocol", value: i.protocol },
      { label: "Pool status", value: s },
      { label: "Pool admin", value: `${singleKey ? "Single account" : "Contract"} ${short(i.admin)}` },
    ],
    note: "Blend v2 contracts were audited with formal verification. Points come off for a paused pool and for a pool run by a single key.",
  };
}

export function concentrationFactor(): FactorResult {
  return {
    key: "concentration",
    name: "Concentration",
    weight: WEIGHTS.concentration,
    score: null,
    measured: false,
    lines: [],
    note: "Needs per-account positions from an event indexer. Not scored in v0.1; its weight is spread across the other factors.",
  };
}

export function caps(i: MarketInputs): Cap[] {
  const out: Cap[] = [];
  const s = statusLabel(i.status);
  if (s === "Frozen") out.push({ grade: "D", reason: "Pool is frozen and refuses new deposits" });
  if (s === "Setup") out.push({ grade: "D", reason: "Pool is still in setup" });
  if (s === "On ice") out.push({ grade: "B", reason: "Pool is on ice and refuses new borrowing" });
  const col = activeCollateral(i.collateral);
  const unpriced = col.filter((c) => c.priceAge === null);
  if (unpriced.length)
    out.push({ grade: "B", reason: `No oracle price for ${unpriced.map((c) => c.symbol).join(", ")}` });
  const stale = col.filter((c) => c.priceAge !== null && c.priceAge > STALE_PRICE_SECONDS);
  if (stale.length)
    out.push({ grade: "B", reason: `Price older than 24 hours for ${stale.map((c) => c.symbol).join(", ")}` });
  const cover = backstopCover(i);
  if (cover < MIN_BACKSTOP_COVER)
    out.push({ grade: "BB", reason: `Backstop covers ${pct(cover)} of borrowing, under the 5% minimum` });
  if (i.market.suppliedUsd < MIN_MARKET_USD)
    out.push({ grade: "BBB", reason: `Only ${usd(i.market.suppliedUsd)} of USDC supplied, under the $250K needed to rate higher` });
  return out;
}

export function rate(i: MarketInputs, inputsHash = ""): MarketRating {
  const factors = [
    oracleFactor(i),
    collateralFactor(i),
    backstopFactor(i),
    liquidityFactor(i),
    protocolFactor(i),
    concentrationFactor(),
  ];
  const measured = factors.filter((f) => f.measured && f.score !== null);
  const totalWeight = measured.reduce((a, f) => a + f.weight, 0);
  const rawScore = Math.round(measured.reduce((a, f) => a + f.weight * (f.score as number), 0) / totalWeight);

  const capList = caps(i);
  let grade = gradeFromScore(rawScore);
  let score = rawScore;
  for (const c of capList) {
    if (gradeIndex(c.grade) < gradeIndex(grade)) grade = c.grade;
  }
  if (gradeIndex(grade) < gradeIndex(gradeFromScore(rawScore))) score = Math.min(rawScore, GRADE_CEILING[grade]);

  return {
    id: i.pool,
    inputs: i,
    factors,
    caps: capList,
    rawScore,
    score,
    grade,
    gradeIndex: gradeIndex(grade),
    methodology: METHODOLOGY_VERSION,
    inputsHash,
  };
}

export function short(id: string) {
  return id.length > 12 ? `${id.slice(0, 4)}…${id.slice(-4)}` : id;
}
