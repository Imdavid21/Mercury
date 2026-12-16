import type { BoardRow } from "@/components/ratings-board";
import type { OrbitBody } from "@/components/orbit";
import { activeCollateral, backstopCover, statusLabel } from "@/lib/rater/score";
import { GRADES, type MarketRating } from "@/lib/rater/types";

export function toRow(m: MarketRating): BoardRow {
  const cover = backstopCover(m.inputs);
  return {
    id: m.id,
    name: m.inputs.poolName,
    protocol: `${m.inputs.protocol}${m.inputs.network === "testnet" ? " testnet" : ""}`,
    grade: m.grade,
    gradeIndex: m.gradeIndex,
    score: m.score,
    apy: m.inputs.market.supplyApy,
    supplied: m.inputs.market.suppliedUsd,
    utilization: m.inputs.market.utilization,
    cover: cover === Infinity ? null : cover,
    status: statusLabel(m.inputs.status),
    capped: m.caps.length > 0,
    symbols: ["USDC", ...topCollateral(m).filter((s) => s.toUpperCase() !== "USDC")].slice(0, 3),
    risk: mainRisk(m),
  };
}

function topCollateral(m: MarketRating) {
  return activeCollateral(m.inputs.collateral)
    .sort((a, b) => b.suppliedUsd * b.cFactor - a.suppliedUsd * a.cFactor)
    .map((c) => c.symbol);
}

/** A few words on what holds the grade down: the binding cap, or the weakest factor. */
export function mainRisk(m: MarketRating) {
  if (m.caps.length) {
    const r = m.caps.slice().sort((a, b) => GRADES.indexOf(a.grade) - GRADES.indexOf(b.grade))[0].reason;
    if (/on ice/i.test(r)) return "Borrowing paused";
    if (/frozen|setup/i.test(r)) return "Pool not live";
    if (/backstop/i.test(r)) return "Thin backstop";
    if (/supplied/i.test(r)) return "Small market";
    if (/price/i.test(r)) return "Stale or missing price";
    return r;
  }
  const weakest = m.factors.filter((f) => f.measured && f.score !== null).sort((a, b) => (a.score as number) - (b.score as number))[0];
  return weakest ? `Weakest: ${weakest.name.toLowerCase()}` : "n/a";
}

export function toBody(m: MarketRating): OrbitBody {
  return {
    id: m.id,
    name: m.inputs.poolName,
    protocol: m.inputs.protocol,
    grade: m.grade,
    gradeIndex: m.gradeIndex,
    supplied: m.inputs.market.suppliedUsd,
    apy: m.inputs.market.supplyApy,
  };
}

/** One plain sentence on why a market has its grade. */
export function rationale(m: MarketRating) {
  const measured = m.factors.filter((f) => f.measured && f.score !== null);
  const weakest = measured.slice().sort((a, b) => (a.score as number) - (b.score as number))[0];
  const strongest = measured.slice().sort((a, b) => (b.score as number) - (a.score as number))[0];
  if (m.caps.length) {
    const cap = m.caps.slice().sort((a, b) => GRADES.indexOf(a.grade) - GRADES.indexOf(b.grade))[0];
    const tail = m.rawScore !== m.score ? ` Without the cap the weighted score would be ${m.rawScore}.` : "";
    return `Held to ${m.grade} because ${cap.reason.charAt(0).toLowerCase()}${cap.reason.slice(1)}.${tail}`;
  }
  return `Scores ${m.score} of 100. ${strongest.name} is the strongest factor at ${Math.round(strongest.score as number)}, and ${weakest.name.toLowerCase()} the weakest at ${Math.round(weakest.score as number)}.`;
}
