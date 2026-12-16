import { GRADES, type Grade } from "@/lib/rater/types";
import type { AssetProfile } from "./profiles";

export const ASSET_METHODOLOGY = "0.2";

export const ASSET_WEIGHTS = { underlying: 35, pricing: 25, redemption: 20, wrapper: 20 } as const;

const UNDERLYING = { "us-gov": 100, "aaa-structured": 85, gold: 70, "ig-sovereign": 65 } as const;
const WRAPPER = { "registered-fund": 100, "regulated-fund": 80, "spv-note": 70, unregulated: 35 } as const;
const REDEMPTION = { instant: 100, "same-day": 95, daily: 90, t2: 80, weekly: 55 } as const;

export interface AssetFactor {
  key: keyof typeof ASSET_WEIGHTS;
  name: string;
  weight: number;
  score: number;
  note: string;
}

export interface AssetRating {
  symbol: string;
  profile: AssetProfile;
  grade: Grade;
  gradeIndex: number;
  score: number;
  rawScore: number;
  factors: AssetFactor[];
  caps: { grade: Grade; reason: string }[];
  /** Loan-to-value the desk applies at this grade, as a fraction. */
  ltv: number;
  /** The desk can hold it without the issuer's approval. */
  eligible: boolean;
}

/** Desk loan-to-value per grade, D to AAA. Matches the desk contract config. */
export const LTV_BPS = [0, 0, 0, 0, 6_000, 7_500, 8_500, 9_000];

function pricingScore(p: AssetProfile) {
  const n = p.priceSources.length;
  const base = n >= 3 ? 100 : n === 2 ? 75 : n === 1 ? 45 : 0;
  return Math.max(0, base - (p.currency === "USD" ? 0 : 15));
}

const gradeFor = (s: number): Grade =>
  s >= 90 ? "AAA" : s >= 80 ? "AA" : s >= 70 ? "A" : s >= 60 ? "BBB" : s >= 50 ? "BB" : s >= 40 ? "B" : s >= 25 ? "CCC" : "D";

export function rateAsset(p: AssetProfile): AssetRating {
  const factors: AssetFactor[] = [
    { key: "underlying", name: "Underlying credit", weight: ASSET_WEIGHTS.underlying, score: UNDERLYING[p.underlying], note: p.underlyingNote },
    {
      key: "pricing",
      name: "Price integrity",
      weight: ASSET_WEIGHTS.pricing,
      score: pricingScore(p),
      note: `${p.priceSources.length} independent price source${p.priceSources.length === 1 ? "" : "s"}: ${p.priceSources.join(", ")}.${p.currency === "USD" ? "" : ` Priced in ${p.currency}, so loans in USDC carry currency risk.`}`,
    },
    { key: "redemption", name: "Redemption", weight: ASSET_WEIGHTS.redemption, score: REDEMPTION[p.redemption], note: p.redemptionNote },
    { key: "wrapper", name: "Wrapper and issuer", weight: ASSET_WEIGHTS.wrapper, score: WRAPPER[p.wrapper], note: p.wrapperNote },
  ];
  const raw = Math.round(factors.reduce((a, f) => a + (f.score * f.weight) / 100, 0));
  const caps: { grade: Grade; reason: string }[] = [];
  if (p.currency !== "USD") caps.push({ grade: "A", reason: `Priced in ${p.currency} against USDC loans` });
  if (p.priceSources.length < 2) caps.push({ grade: "BBB", reason: "Fewer than two independent price sources" });
  if (p.stellarUsd !== null && p.stellarUsd < 1_000_000) caps.push({ grade: "BB", reason: "Under $1M tokenized on Stellar" });
  let grade = gradeFor(raw);
  for (const c of caps) if (GRADES.indexOf(c.grade) < GRADES.indexOf(grade)) grade = c.grade;
  const gradeIndex = GRADES.indexOf(grade);
  const ceiling = [24, 39, 49, 59, 69, 79, 89, 100][gradeIndex];
  return {
    symbol: p.symbol,
    profile: p,
    grade,
    gradeIndex,
    score: Math.min(raw, ceiling),
    rawScore: raw,
    factors,
    caps,
    ltv: LTV_BPS[gradeIndex] / 10_000,
    eligible: !p.permissioned,
  };
}
