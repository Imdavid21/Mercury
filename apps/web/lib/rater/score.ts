import { fmtUsd as usd } from "../format";
import { monthsLive, profileFor, recentIncidents } from "./protocols";
import {
  GRADES,
  METHODOLOGY_VERSION,
  type AssetClass,
  type Cap,
  type CollateralInput,
  type FactorResult,
  type Grade,
  type Control,
  type MarketInputs,
  type MarketRating,
  type PriceSourceKind,
  type StandardCheck,
  type Stress,
} from "./types";

export const WEIGHTS = {
  oracle: 20,
  collateral: 15,
  backstop: 15,
  liquidity: 15,
  security: 20,
  scale: 15,
} as const;

export const GRADE_FLOOR: Record<Grade, number> = {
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

/**
 * How far a price can be trusted by where it comes from. Applied in place of the class discount once the
 * source is read from the oracle contract. A Stellar DEX feed is judged separately, by how much actually trades.
 */
export const SOURCE_QUALITY: Record<PriceSourceKind, number> = {
  exchanges: 1,
  median: 1,
  fx: 0.95,
  // A test feed is one price set by one key.
  test: 0.7,
  dex: 0.9,
  fixed: 0.85,
  unknown: 0.7,
};

export const STALE_PRICE_SECONDS = 24 * 3600;
/** Backstop cover under this caps the grade at BBB, and under a quarter of it at BB. */
export const MIN_BACKSTOP_COVER = 0.01;
/** Where SDF published the standards the check below reads each market against. */
export const SDF_STANDARDS_URL = "https://stellar.org/blog/ecosystem/stellar-defi-security-standards-and-best-practices";
/** SDF's DeFi security standards give about 5% of user liabilities as the benchmark for first-loss capital. */
export const SDF_BUFFER_BENCHMARK = 0.05;
/** A DEX-priced asset needs at least this much daily volume, or 2% of the borrowing it backs if that is more. */
export const THIN_MARKET_USD = 50_000;
export const THIN_MARKET_SHARE = 0.02;
/** Size gates: a market must be at least this large to be rated above the grade next to it. */
export const SIZE_GATES: { usd: number; grade: Grade }[] = [
  { usd: 25_000, grade: "B" },
  { usd: 250_000, grade: "BB" },
  { usd: 1_000_000, grade: "BBB" },
];
export const MIN_MARKET_USD = 1_000_000;

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
const pct = (n: number, digits = 1) => `${(n * 100).toFixed(digits)}%`;
const age = (s: number | null) =>
  s === null ? "unpriced" : s < 120 ? `${Math.round(s)}s` : s < 7200 ? `${Math.round(s / 60)}m` : `${(s / 3600).toFixed(1)}h`;

export function gradeFromScore(score: number): Grade {
  for (const g of ["AAA", "AA", "A", "BBB", "BB", "B"] as Grade[]) {
    if (score >= GRADE_FLOOR[g]) return g;
  }
  return "CCC";
}

export const gradeIndex = (g: Grade) => GRADES.indexOf(g);

/** Assets the pool accepts as collateral, supplied or not. Anyone can deposit one and borrow against it. */
export function listedCollateral(c: CollateralInput[]) {
  return c.filter((x) => x.cFactor > 0);
}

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

/** Daily DEX volume a DEX-priced asset needs before one trade stops being able to set its price. */
export function thinFloor(c: CollateralInput) {
  return Math.max(THIN_MARKET_USD, borrowingPower(c) * THIN_MARKET_SHARE);
}

/**
 * True when an asset's price comes from Stellar DEX trades and too little of it trades there.
 * XLM is the DEX's own base asset and is not measured.
 */
export function isThin(c: CollateralInput) {
  if (c.priceSource?.kind !== "dex" || c.symbol.toUpperCase() === "XLM") return false;
  return c.dexVolumeUsd !== null && c.dexVolumeUsd !== undefined && c.dexVolumeUsd < thinFloor(c);
}

/** 0 to 1: how far to trust the way this asset's price reaches the pool. */
export function sourceQuality(c: CollateralInput): number {
  const src = c.priceSource;
  if (!src) return PRICING_EASE[c.cls];
  if (src.kind === "unknown") return SOURCE_QUALITY.unknown * PRICING_EASE[c.cls];
  if (src.kind === "fixed") return c.cls === "stable" ? SOURCE_QUALITY.fixed : 0.4;
  let q = SOURCE_QUALITY[src.kind];
  if (src.kind === "dex" && c.symbol.toUpperCase() !== "XLM") {
    if (isThin(c)) q = 0.2;
    else if (c.dexVolumeUsd === null || c.dexVolumeUsd === undefined) q = 0.6;
  }
  // No limit on how far a price may jump between two readings.
  if (src.maxDev === 0 && src.kind !== "test") q *= 0.95;
  return q;
}

export const SOURCE_NAME: Record<PriceSourceKind, string> = {
  exchanges: "Exchange feed",
  median: "Median of several sources",
  fx: "Fiat rates feed",
  dex: "Stellar DEX trades",
  fixed: "Fixed price",
  test: "Test feed",
  unknown: "Not identified",
};

export function oracleFactor(i: MarketInputs): FactorResult {
  if (i.fullData === false) return unread("oracle", "Oracle integrity", WEIGHTS.oracle, i.supplyOnly ? 70 : 40);
  const col = activeCollateral(i.collateral);
  const score = weighted(
    col.map((c) => ({ w: borrowingPower(c), v: priceAgeScore(c.priceAge) * sourceQuality(c) })),
    100,
  );
  const oldest = col.reduce<number | null>(
    (a, c) => (c.priceAge === null ? a : a === null ? c.priceAge : Math.max(a, c.priceAge)),
    null,
  );
  const unpriced = col.filter((c) => c.priceAge === null).length;
  const kinds = [...new Set(col.map((c) => c.priceSource?.kind).filter(Boolean))] as PriceSourceKind[];
  const thin = listedCollateral(i.collateral).filter(isThin);
  const guards = col.map((c) => c.priceSource?.maxDev).filter((d): d is number => d !== undefined);
  const lines = [
    { label: "Pool oracle", value: i.oracleInfo ? `${i.oracleInfo.label} ${short(i.oracle)}` : short(i.oracle) },
    ...(kinds.length ? [{ label: "Prices come from", value: kinds.map((k) => SOURCE_NAME[k]).join(", ") }] : []),
    ...(i.oracleInfo?.minSources ? [{ label: "Sources behind each price", value: `${i.oracleInfo.minSources} or more` }] : []),
    ...(i.oracleInfo?.maxAge ? [{ label: "Oldest price the oracle accepts", value: age(i.oracleInfo.maxAge) }] : []),
    ...(guards.length
      ? [{ label: "Largest jump accepted between readings", value: guards.every((d) => d === 0) ? "No limit" : `${Math.min(...guards.filter((d) => d > 0))}% to ${Math.max(...guards)}%` }]
      : []),
    { label: "Collateral assets priced", value: `${col.length - unpriced} of ${col.length}` },
    { label: "Oldest collateral price", value: age(oldest) },
    ...thin.map((c) => ({ label: `${c.symbol} traded on the DEX`, value: `${usd(c.dexVolumeUsd ?? 0)} a day` })),
  ];
  return {
    key: "oracle",
    name: "Oracle integrity",
    weight: WEIGHTS.oracle,
    score: clamp(score),
    measured: true,
    lines,
    note:
      "Each collateral price is scored for freshness and for where it comes from, read from the oracle contract itself. A price built from several exchanges or a median of sources keeps full marks. A price taken from Stellar DEX trades is checked against how much of the asset trades there, because one order can set the price of a thin market.",
  };
}

export function collateralFactor(i: MarketInputs): FactorResult {
  if (i.fullData === false) return unread("collateral", "Collateral quality", WEIGHTS.collateral, i.supplyOnly ? 70 : 40);
  const col = activeCollateral(i.collateral);
  const score = weighted(
    col.map((c) => ({
      w: borrowingPower(c),
      v: clamp(CLASS_BASE[c.cls] - Math.max(0, c.cFactor - CLASS_SAFE_CF[c.cls]) * 200 - (noExit(c) ? NO_EXIT_PENALTY : 0)),
    })),
    100,
  );
  const total = col.reduce((a, c) => a + borrowingPower(c), 0);
  const top = col.reduce<CollateralInput | null>((a, c) => (!a || borrowingPower(c) > borrowingPower(a) ? c : a), null);
  const stuck = col.filter(noExit);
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
      ...(top && total > 0 ? [{ label: "Largest single asset", value: `${top.symbol}, ${pct(borrowingPower(top) / total, 0)}` }] : []),
      ...stuck.map((c) => ({ label: `${c.symbol} sold on the DEX, last 7 days`, value: "None" })),
    ],
    note: "Each collateral asset scores by class, minus points when its collateral factor is aggressive for that class, and minus points when nothing of it has traded on the Stellar DEX in a week, because a liquidator then depends on the issuer to redeem it. Weighted by borrowing power.",
  };
}

export const NO_EXIT_PENALTY = 8;

/** A tokenized asset that did not trade at all on the Stellar DEX in the last week. */
export function noExit(c: CollateralInput) {
  return (c.cls === "rwa" || c.cls === "unknown") && c.dexVolumeUsd === 0;
}

export function backstopCover(i: MarketInputs) {
  const effective = i.backstop.valueUsd * (1 - i.backstop.q4wShare);
  if (i.pool_totals.borrowedUsd <= 1) return Infinity;
  return effective / i.pool_totals.borrowedUsd;
}

/** 1% cover scores 40, the 5% SDF benchmark scores 80, 10% or more scores 100. */
export function coverScore(cover: number) {
  if (cover === Infinity) return 100;
  if (cover <= 0) return 0;
  if (cover >= 0.1) return 100;
  if (cover >= SDF_BUFFER_BENCHMARK) return 80 + ((cover - 0.05) / 0.05) * 20;
  if (cover >= 0.01) return 40 + ((cover - 0.01) / 0.04) * 40;
  return (cover / 0.01) * 40;
}

/**
 * Gap stress. Assume every dollar borrowed sits at its limit against the pool's riskiest collateral, then let
 * that collateral fall at once, before anyone can liquidate. The loss is what the collateral no longer covers.
 * `breakEven` is the fall at which that loss equals the first-loss capital. It is a bound, not a forecast.
 */
export function stress(i: MarketInputs): Stress | null {
  if (i.fullData === false || i.supplyOnly) return null;
  const debt = i.pool_totals.borrowedUsd;
  if (debt <= 1) return null;
  const risky = activeCollateral(i.collateral)
    .filter((c) => c.cls !== "stable" && c.cls !== "fx")
    .sort((a, b) => b.cFactor - a.cFactor);
  if (!risky.length) return null;
  const buffer = i.hasBackstop === false || i.backstopRead === false ? 0 : i.backstop.valueUsd * (1 - i.backstop.q4wShare);
  const loss = (fall: number) => {
    let left = debt;
    let total = 0;
    for (const c of risky) {
      const used = Math.min(left, borrowingPower(c));
      if (used <= 0) break;
      total += (used / c.cFactor) * Math.max(0, c.cFactor - (1 - fall));
      left -= used;
    }
    return total;
  };
  const lossAtHalf = loss(0.5);
  if (loss(1) <= buffer) return { breakEven: 1, lossAtHalf, buffer };
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    if (loss(mid) > buffer) hi = mid;
    else lo = mid;
  }
  return { breakEven: lo, lossAtHalf, buffer };
}

export function backstopFactor(i: MarketInputs): FactorResult {
  if (i.backstopRead === false) return unread("backstop", "Backstop coverage", WEIGHTS.backstop, 40);
  if (i.hasBackstop === false) {
    return {
      key: "backstop",
      name: "Backstop coverage",
      weight: WEIGHTS.backstop,
      score: i.supplyOnly ? 60 : 0,
      measured: true,
      lines: [{ label: "First-loss capital", value: "None" }],
      note: i.supplyOnly
        ? "No backstop, but borrowing is switched off, so there is no borrower debt for one to cover."
        : "The protocol has no first-loss capital in front of lenders, so any bad debt falls on them.",
    };
  }
  const cover = backstopCover(i);
  const st = stress(i);
  return {
    key: "backstop",
    name: "Backstop coverage",
    weight: WEIGHTS.backstop,
    score: clamp(coverScore(cover)),
    measured: true,
    lines: [
      { label: "Backstop value", value: usd(i.backstop.valueUsd) },
      { label: "Queued to withdraw", value: pct(i.backstop.q4wShare) },
      { label: "Pool borrowed", value: usd(i.pool_totals.borrowedUsd) },
      { label: "Cover after queued withdrawals", value: cover === Infinity ? "no borrowing" : pct(cover) },
      ...(st ? [{ label: "Sudden fall in risky collateral before lenders lose", value: st.breakEven >= 1 ? "Any" : pct(st.breakEven, 0) }] : []),
    ],
    note: "Backstop value net of queued withdrawals, against everything borrowed from the pool. 1% cover scores 40, the 5% benchmark in SDF's DeFi security standards scores 80, 10% scores 100. The last line is a worst case: every borrower at the limit and no time to liquidate.",
  };
}

export function liquidityFactor(i: MarketInputs): FactorResult {
  const u = i.supplyOnly ? 0 : i.market.utilization;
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

/** Code review, time in production, admin control and incident record. */
export function securityFactor(i: MarketInputs): FactorResult {
  const p = profileFor(i.protocol);
  const now = i.readAt;
  const lines: { label: string; value: string }[] = [{ label: "Protocol", value: i.protocol }];
  if (!p) {
    return { key: "security", name: "Security and track record", weight: WEIGHTS.security, score: 20, measured: true, lines, note: "No public security record found for this protocol." };
  }
  const own = p.audits.length;
  const formal = p.audits.some((a) => a.formal);
  let score = own === 0 ? (p.forkOf ? 35 : 15) : formal ? 70 : own >= 2 ? 60 : 55;
  if (p.forkOf && own > 0) score -= 5;
  const months = monthsLive(p, now);
  score += Math.min(20, months * 1.25);
  const s = statusLabel(i.status);
  if (s === "On ice") score -= 25;
  if (s === "Frozen" || s === "Setup") score = 0;
  const control = controlOf(i);
  score -= CONTROL_PENALTY[control.kind];
  const hits = recentIncidents(p, i.pool, i.poolName, now);
  for (const h of hits) score -= h.scope === "protocol" ? 35 : 25;

  lines.push(
    { label: "Audits", value: own ? p.audits.map((a) => firm(a.by)).join("; ") : p.forkOf ? `None of its own, forks ${p.forkOf}` : "None found" },
    { label: "Formal verification", value: formal ? "Yes" : "No" },
    { label: "In production", value: `${Math.floor(months)} months` },
    { label: "Who can change the pool", value: control.label },
    ...(i.admin ? [{ label: "Admin address", value: short(i.admin) }] : []),
    { label: "Incidents, last 12 months", value: hits.length ? hits.map((h) => h.date).join(", ") : "None" },
  );
  return {
    key: "security",
    name: "Security and track record",
    weight: WEIGHTS.security,
    score: clamp(score),
    measured: true,
    lines,
    note: "Audits and formal verification set the base. Each month in production adds up to 20 points. Mercury follows the admin address down to the keys behind it: a pool one key can change loses 10 points, a multisig, a DAO with a timelock or a locked admin lose none. A paused pool and any incident in the last year take points off.",
  };
}

export const CONTROL_PENALTY: Record<Control["kind"], number> = {
  locked: 0,
  multisig: 0,
  dao: 0,
  contract: 3,
  unknown: 3,
  single: 10,
};

/** Control as read from chain, or the old guess from the address type for records without it. */
export function controlOf(i: MarketInputs): Control {
  if (i.control) return i.control;
  if (!i.admin) return { kind: "unknown", label: "Not read" };
  return i.admin.startsWith("G") ? { kind: "single", label: "Single account" } : { kind: "contract", label: "Contract" };
}

/** Market size on a log scale: $10K scores 0, $1M about 54, $50M or more 100. */
export function scaleScore(suppliedUsd: number) {
  if (suppliedUsd <= 10_000) return 0;
  return clamp(((Math.log10(suppliedUsd) - 4) / (Math.log10(5e7) - 4)) * 100);
}

export function scaleFactor(i: MarketInputs): FactorResult {
  if (i.network === "testnet") {
    return {
      key: "scale",
      name: "Size",
      weight: WEIGHTS.scale,
      score: null,
      measured: false,
      lines: [],
      note: "Testnet pools hold test tokens, so their size says nothing about risk. Not scored; the weight is spread across the other factors.",
    };
  }
  return {
    key: "scale",
    name: "Size",
    weight: WEIGHTS.scale,
    score: Math.round(scaleScore(i.market.suppliedUsd)),
    measured: true,
    lines: [
      { label: "USDC supplied", value: usd(i.market.suppliedUsd) },
      { label: "Whole pool supplied", value: usd(i.pool_totals.suppliedUsd) },
    ],
    note: "Larger markets are harder to move with one trade and give lenders a deeper exit. Scored on a log scale from $10K to $50M.",
  };
}

function unread(key: FactorResult["key"], name: string, weight: number, score: number): FactorResult {
  return {
    key,
    name,
    weight,
    score,
    measured: true,
    lines: [{ label: "Read onchain", value: "Not yet" }],
    note: "Mercury does not read this protocol's oracle and collateral yet, so this factor takes a conservative fixed score and the grade is capped at BB.",
  };
}

/** An audit's first clause: "Guardian, review of the fork" gives "Guardian". Commas inside brackets do not split. */
const firm = (by: string) => by.replace(/,(?![^(]*\)).*$/, "");

/** The date twelve months after an incident, when its cap lifts. */
const lifts = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};

export function caps(i: MarketInputs): Cap[] {
  const out: Cap[] = [];
  const s = statusLabel(i.status);
  if (s === "Frozen") out.push({ grade: "D", reason: "Pool is frozen and refuses new deposits", fix: "Lifts when the pool takes deposits again." });
  if (s === "Setup") out.push({ grade: "D", reason: "Pool is still in setup", fix: "Lifts when the pool's admin switches it on." });
  if (s === "On ice") out.push({ grade: "B", reason: "Pool is on ice and refuses new borrowing", fix: "Lifts when the pool allows new borrowing again." });
  const col = activeCollateral(i.collateral);
  const names = (list: CollateralInput[]) => list.map((c) => c.symbol).join(", ");
  const unpriced = col.filter((c) => c.priceAge === null);
  if (unpriced.length) out.push({ grade: "B", reason: `No oracle price for ${names(unpriced)}`, fix: `Lifts when the pool's oracle prices ${names(unpriced)}.` });
  const stale = col.filter((c) => c.priceAge !== null && c.priceAge > STALE_PRICE_SECONDS);
  if (stale.length) out.push({ grade: "B", reason: `Price older than 24 hours for ${names(stale)}`, fix: `Lifts when the oracle updates ${names(stale)}.` });
  if (i.backstopRead === false) {
    // counted in the partial-data cap below
  } else if (i.hasBackstop !== false) {
    const cover = backstopCover(i);
    const effective = i.backstop.valueUsd * (1 - i.backstop.q4wShare);
    const short = (target: number) => usd(Math.max(0, target * i.pool_totals.borrowedUsd - effective));
    if (cover < MIN_BACKSTOP_COVER / 4)
      out.push({
        grade: "BB",
        reason: `Backstop covers ${pct(cover)} of borrowing, under 0.25%`,
        fix: `Needs ${short(MIN_BACKSTOP_COVER / 4)} more in the backstop to reach 0.25% of borrowing, and ${short(MIN_BACKSTOP_COVER)} more to reach 1%.`,
      });
    else if (cover < MIN_BACKSTOP_COVER)
      out.push({
        grade: "BBB",
        reason: `Backstop covers ${pct(cover)} of borrowing, under 1%`,
        fix: `Needs ${short(MIN_BACKSTOP_COVER)} more in the backstop to reach 1% of borrowing.`,
      });
  } else if (!i.supplyOnly) {
    out.push({ grade: "BB", reason: "No backstop stands in front of lenders", fix: "Lifts when the protocol puts first-loss capital in front of lenders." });
  }
  // Checked for every listed asset, supplied or not: the YieldBlox attacker brought the collateral with them.
  for (const c of listedCollateral(i.collateral).filter(isThin)) {
    out.push({
      grade: "B",
      reason: `${c.symbol} is priced from Stellar DEX trades and only ${usd(c.dexVolumeUsd ?? 0)} a day trades there, so one order can set its price`,
      fix: `Lifts when ${c.symbol} trades ${usd(thinFloor(c))} a day on the Stellar DEX, when the pool prices it from a feed that does not depend on those trades, or when it stops counting as collateral.`,
    });
  }
  if (col.some((c) => c.priceSource?.kind === "test"))
    out.push({ grade: "A", reason: "Collateral is priced by a test feed that one key sets", fix: "Lifts when the pool reads a production price feed." });
  const protocol = i.protocol.replace(/ testnet$/, "");
  if (i.official === false) out.push({ grade: "BB", reason: `${protocol} has not listed this market as official`, fix: `Lifts when ${protocol} lists the market as official.` });
  if (i.fullData === false)
    out.push({ grade: "BB", reason: "Oracle and collateral are not yet read onchain for this protocol", fix: "Lifts when Mercury reads this protocol's oracle and collateral from chain." });
  for (const g of i.network === "testnet" ? [] : SIZE_GATES) {
    if (i.market.suppliedUsd < g.usd) {
      out.push({
        grade: g.grade,
        reason: `${usd(i.market.suppliedUsd)} of USDC supplied, under the ${usd(g.usd)} needed to rate above ${g.grade}`,
        fix: `Needs ${usd(g.usd - i.market.suppliedUsd)} more USDC supplied.`,
      });
      break;
    }
  }
  const p = profileFor(i.protocol);
  if (p) {
    if (p.audits.length === 0)
      out.push({ grade: "BB", reason: p.forkOf ? `No audit of its own; it forks ${p.forkOf}` : "No public audit", fix: "Lifts when an audit of this code is published." });
    for (const h of recentIncidents(p, i.pool, i.poolName, i.readAt)) {
      out.push(
        h.scope === "protocol"
          ? { grade: "BB", reason: `Protocol incident on ${h.date}`, fix: `Lifts on ${lifts(h.date)}, twelve months after the incident.` }
          : { grade: "BBB", reason: `Exploited on ${h.date}; held at BBB for twelve months`, fix: `Lifts on ${lifts(h.date)}.` },
      );
    }
  }
  return out;
}

export interface Step {
  kind: "cap" | "score";
  title: string;
  fix: string;
  /** For a cap, the grade it holds the market to. For the score step, the grade the score earns today. */
  grade: Grade;
  /** False for a cap that does not lower the grade at this score but would stop it rising past its own grade. */
  binding: boolean;
}

/** Caps that hold the grade below what the weighted score earns, tightest first. */
export function bindingCaps(m: Pick<MarketRating, "caps" | "rawScore">): Cap[] {
  const free = gradeFromScore(m.rawScore);
  return m.caps.filter((c) => gradeIndex(c.grade) < gradeIndex(free)).sort((a, b) => gradeIndex(a.grade) - gradeIndex(b.grade));
}

/**
 * What stands between a market and a better grade, in the order it has to be dealt with: the caps that bind
 * now, tightest first, then the points of score the next grade needs, then the caps that would bind once the
 * score rises. No factor score moves the grade while a cap holds it, which is why caps come first.
 */
export function path(m: MarketRating): Step[] {
  const free = gradeFromScore(m.rawScore);
  const binding = bindingCaps(m);
  const waiting = m.caps.filter((c) => !binding.includes(c)).sort((a, b) => gradeIndex(a.grade) - gradeIndex(b.grade));
  const out: Step[] = binding.map((c) => ({ kind: "cap", title: c.reason, fix: c.fix ?? "", grade: c.grade, binding: true }));
  if (free !== "AAA") {
    const next = GRADES[gradeIndex(free) + 1];
    const need = GRADE_FLOOR[next] - m.rawScore;
    const measured = m.factors.filter((f) => f.measured && f.score !== null);
    // The factor with the most weighted points left to gain.
    const best = measured.slice().sort((a, b) => b.weight * (100 - (b.score as number)) - a.weight * (100 - (a.score as number)))[0];
    if (best && need > 0)
      out.push({
        kind: "score",
        title: `${need} more ${need === 1 ? "point" : "points"} of weighted score for ${next}`,
        fix: `${best.name} scores ${Math.round(best.score as number)} and carries ${best.weight}% of the grade, so it has the most to give.`,
        grade: free,
        binding: false,
      });
  }
  for (const c of waiting) out.push({ kind: "cap", title: c.reason, fix: c.fix ?? "", grade: c.grade, binding: false });
  return out;
}

export function rate(i: MarketInputs, inputsHash = ""): MarketRating {
  const factors = [
    oracleFactor(i),
    collateralFactor(i),
    backstopFactor(i),
    liquidityFactor(i),
    securityFactor(i),
    scaleFactor(i),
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
    standards: standards(i),
    stress: stress(i),
  };
}

/**
 * The market against the seven areas of SDF's DeFi security standards that can be checked from public data.
 * This is a reading of evidence, not a certification: "pass" means Mercury found what the standard asks for.
 */
export function standards(i: MarketInputs): StandardCheck[] {
  const out: StandardCheck[] = [];
  const col = activeCollateral(i.collateral);
  const p = profileFor(i.protocol);

  // 1. First-loss capital, about 5% of liabilities.
  if (i.backstopRead === false) out.push({ key: "buffer", title: "First-loss capital", status: "unknown", evidence: "Mercury cannot read this protocol's backstop yet." });
  else if (i.hasBackstop === false)
    out.push({
      key: "buffer",
      title: "First-loss capital",
      status: i.supplyOnly ? "partial" : "fail",
      evidence: i.supplyOnly ? "None, and borrowing is switched off, so there is no debt to cover." : "None. A loss lands on lenders in the same transaction.",
    });
  else {
    const cover = backstopCover(i);
    out.push({
      key: "buffer",
      title: "First-loss capital",
      status: cover >= SDF_BUFFER_BENCHMARK ? "pass" : cover >= MIN_BACKSTOP_COVER ? "partial" : "fail",
      evidence: cover === Infinity ? "Nothing is borrowed, so there is nothing to cover." : `Backstop covers ${pct(cover)} of borrowing. The benchmark is 5%.`,
    });
  }

  // 2. Oracle design.
  if (i.fullData === false) out.push({ key: "oracle", title: "Oracle design", status: "unknown", evidence: "Mercury cannot read this protocol's oracle yet." });
  else if (!listedCollateral(i.collateral).length) out.push({ key: "oracle", title: "Oracle design", status: "pass", evidence: "No collateral is priced, so no price can be attacked." });
  else {
    const thin = listedCollateral(i.collateral).filter(isThin);
    const weak = col.filter((c) => !c.priceSource || ["unknown", "fixed", "dex", "test"].includes(c.priceSource.kind));
    const unguarded = col.filter((c) => c.priceSource?.maxDev === 0);
    out.push({
      key: "oracle",
      title: "Oracle design",
      status: thin.length ? "fail" : weak.length || unguarded.length ? "partial" : "pass",
      evidence: thin.length
        ? `${thin.map((c) => c.symbol).join(", ")} priced from a DEX market that trades ${usd(Math.min(...thin.map((c) => c.dexVolumeUsd ?? 0)))} a day.`
        : weak.length
          ? `${[...new Set(weak.map((c) => c.priceSource?.kind ?? "unknown"))]
              .map((kind) => `${weak.filter((c) => (c.priceSource?.kind ?? "unknown") === kind).map((c) => c.symbol).join(", ")}: ${SOURCE_NAME[kind]}`)
              .join(". ")}.`
          : unguarded.length
            ? `${unguarded.map((c) => c.symbol).join(", ")} has no limit on price jumps.`
            : `${[...new Set(col.map((c) => c.priceSource!.label))].join("; ")}.`,
    });
  }

  // 3. Stress.
  const st = stress(i);
  if (i.fullData === false) out.push({ key: "stress", title: "Stress resilience", status: "unknown", evidence: "Needs collateral data Mercury cannot read yet." });
  else if (!st) out.push({ key: "stress", title: "Stress resilience", status: "pass", evidence: "No borrowing against volatile collateral." });
  else
    out.push({
      key: "stress",
      title: "Stress resilience",
      status: st.breakEven >= 0.3 ? "pass" : st.breakEven >= 0.15 ? "partial" : "fail",
      evidence:
        st.breakEven >= 1
          ? "First-loss capital covers a total loss of the risky collateral."
          : `Worst case, lenders start losing after a sudden ${pct(st.breakEven, 0)} fall in risky collateral.`,
    });

  // 4. Concentration.
  const total = col.reduce((a, c) => a + borrowingPower(c), 0);
  const risky = col.filter((c) => c.cls !== "stable" && c.cls !== "fx");
  const top = risky.reduce<CollateralInput | null>((a, c) => (!a || borrowingPower(c) > borrowingPower(a) ? c : a), null);
  if (i.fullData === false) out.push({ key: "concentration", title: "Concentration", status: "unknown", evidence: "Needs collateral data Mercury cannot read yet." });
  else if (!top || total <= 0) out.push({ key: "concentration", title: "Concentration", status: "pass", evidence: "No volatile asset backs borrowing." });
  else {
    const share = borrowingPower(top) / total;
    out.push({
      key: "concentration",
      title: "Concentration",
      status: share <= 0.6 ? "pass" : share <= 0.9 ? "partial" : "fail",
      evidence: `${top.symbol} is ${pct(share, 0)} of borrowing power.`,
    });
  }

  // 5. Privileged roles.
  const control = controlOf(i);
  out.push({
    key: "roles",
    title: "Privileged roles",
    status: control.kind === "multisig" || control.kind === "dao" || control.kind === "locked" ? "pass" : control.kind === "single" ? "fail" : "unknown",
    evidence: control.kind === "unknown" ? "Mercury has not read who holds the admin role for this protocol." : (control.detail ?? control.label),
  });

  // 6. Audits.
  const own = p?.audits.length ?? 0;
  out.push({
    key: "audits",
    title: "Published audits",
    status: own > 0 ? "pass" : p?.forkOf ? "partial" : "fail",
    evidence: own > 0 ? p!.audits.map((a) => `${firm(a.by)}, ${a.when}`).join("; ") : p?.forkOf ? `None of its own. It forks ${p.forkOf}, which is audited.` : "None found.",
  });

  // 7. Incident history.
  const hits = p ? recentIncidents(p, i.pool, i.poolName, i.readAt) : [];
  out.push({
    key: "incidents",
    title: "Incident history",
    status: hits.length ? "fail" : p ? "pass" : "unknown",
    evidence: hits.length ? hits.map((h) => `${h.date}: ${h.summary}`).join(" ") : p ? "No incident in the last 12 months." : "No public record found.",
  });
  return out;
}

export function short(id: string) {
  return id.length > 12 ? `${id.slice(0, 4)}…${id.slice(-4)}` : id;
}
