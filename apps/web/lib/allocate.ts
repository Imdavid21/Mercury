import { GRADES, type Grade, type MarketRating } from "./rater/types";

export interface Tier {
  key: "prime" | "core" | "yield";
  name: string;
  symbol: string;
  floor: Grade;
  maxMarketBps: number;
  maxShareBps: number;
  bufferBps: number;
  maxRatingAgeHours: number;
}

/** Mirrors the vault contract config for each tier. */
export const TIERS: Tier[] = [
  { key: "prime", name: "Prime", symbol: "mPRIME", floor: "A", maxMarketBps: 3_500, maxShareBps: 1_000, bufferBps: 500, maxRatingAgeHours: 24 },
  { key: "core", name: "Core", symbol: "mCORE", floor: "BBB", maxMarketBps: 4_000, maxShareBps: 1_000, bufferBps: 500, maxRatingAgeHours: 24 },
  { key: "yield", name: "Yield", symbol: "mYIELD", floor: "BB", maxMarketBps: 5_000, maxShareBps: 1_500, bufferBps: 300, maxRatingAgeHours: 24 },
];

export interface Slice {
  market: MarketRating;
  amount: number;
  share: number;
}

export interface Plan {
  tier: Tier;
  eligible: MarketRating[];
  slices: Slice[];
  idle: number;
  blendedApy: number;
}

/** APYs within this distance count as a tie, and the higher grade wins. */
const APY_TIE = 0.0025;

/**
 * The keeper's allocation rule: rank eligible markets by supply APY (higher
 * grade wins a near tie), then fill each up to its caps, keeping the buffer idle.
 */
export function plan(tier: Tier, markets: MarketRating[], total: number): Plan {
  const floor = GRADES.indexOf(tier.floor);
  const eligible = markets
    .filter((m) => m.gradeIndex >= floor)
    .sort((a, b) => {
      const d = b.inputs.market.supplyApy - a.inputs.market.supplyApy;
      if (Math.abs(d) <= APY_TIE) return b.gradeIndex - a.gradeIndex || d;
      return d;
    });

  const investable = total * (1 - tier.bufferBps / 10_000);
  let left = investable;
  const slices: Slice[] = [];
  for (const m of eligible) {
    if (left <= 0) break;
    const byVault = (total * tier.maxMarketBps) / 10_000;
    // Holding x out of (supply + x) must stay under the share cap.
    const s = tier.maxShareBps / 10_000;
    const byMarket = (s * m.inputs.market.supplied) / (1 - s);
    const amount = Math.max(0, Math.min(left, byVault, byMarket));
    if (amount <= 0) continue;
    slices.push({ market: m, amount, share: amount / total });
    left -= amount;
  }
  const idle = total - slices.reduce((a, s) => a + s.amount, 0);
  const blendedApy = slices.reduce((a, s) => a + s.share * s.market.inputs.market.supplyApy, 0);
  return { tier, eligible, slices, idle, blendedApy };
}
