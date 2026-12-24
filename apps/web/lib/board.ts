import type { AssetRow, BoardRow } from "@/components/ratings-board";
import type { Route } from "@/components/route-panel";
import type { AssetRating } from "@/lib/assets/score";
import { profileFor } from "@/lib/rater/protocols";
import { activeCollateral, backstopCover, bindingCaps, statusLabel } from "@/lib/rater/score";
import { quantumCheck } from "@/lib/rater/quantum";
import type { MarketRating } from "@/lib/rater/types";

/** Onchain pool names keep a " - " separator ("Precept - XLM/USDC"); show the pair, with the curator where there is one. */
export function displayName(name: string) {
  return name
    .replace(/^Precept\s*-\s*/i, "")
    .replace(/\s+Pool\s*-\s*/i, " ")
    .replace(/\s+-\s+/g, " ")
    .trim();
}

/** What the deposit panel needs to know about a mainnet market. */
export function toRoute(m: MarketRating, open: boolean): Route {
  return {
    id: m.id,
    name: displayName(m.inputs.poolName),
    protocol: m.inputs.protocol,
    logo: profileFor(m.inputs.protocol)?.logo ?? null,
    grade: m.grade,
    gradeIndex: m.gradeIndex,
    apy: m.inputs.market.supplyApy,
    warning: rationale(m).replace(/ Without the cap.*$/, ""),
    open,
  };
}

/** `ready` is true when a deposit simulated against the current ledger went through. */
export function toRow(m: MarketRating, ready = false): BoardRow {
  const cover = backstopCover(m.inputs);
  return {
    id: m.id,
    route: ready ? toRoute(m, true) : undefined,
    name: displayName(m.inputs.poolName),
    protocol: `${m.inputs.protocol}${m.inputs.network === "testnet" ? " testnet" : ""}`,
    logo: profileFor(m.inputs.protocol)?.logo ?? null,
    checks: (m.standards ?? []).map((c) => ({ title: c.title, status: c.status, evidence: c.evidence })),
    stale: m.stale ? `last read ${Math.max(1, Math.round((Date.now() / 1000 - m.inputs.readAt) / 60))} min ago` : undefined,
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
    quantum: quantumCheck(m.inputs),
  };
}

function topCollateral(m: MarketRating) {
  return activeCollateral(m.inputs.collateral)
    .sort((a, b) => b.suppliedUsd * b.cFactor - a.suppliedUsd * a.cFactor)
    .map((c) => c.symbol);
}

/** A few words on what holds the grade down: the binding cap, or the weakest factor. */
export function mainRisk(m: MarketRating) {
  const binding = bindingCaps(m);
  if (binding.length) {
    const r = binding[0].reason;
    if (/on ice/i.test(r)) return "Borrowing paused";
    if (/frozen|setup/i.test(r)) return "Pool not live";
    if (/No backstop/i.test(r)) return "No backstop";
    if (/backstop/i.test(r)) return "Thin backstop";
    if (/supplied/i.test(r)) return "Small market";
    if (/price/i.test(r)) return "Stale or missing price";
    if (/Exploited/i.test(r)) return "Exploited this year";
    if (/Protocol incident/i.test(r)) return "Protocol incident";
    if (/audit/i.test(r)) return "No own audit";
    if (/not yet read/i.test(r)) return "Partial data";
    if (/DEX trades/i.test(r)) return "Thin-market price";
    if (/not listed/i.test(r)) return "Not an official market";
    if (/test feed/i.test(r)) return "Test price feed";
    return r;
  }
  const weakest = m.factors.filter((f) => f.measured && f.score !== null).sort((a, b) => (a.score as number) - (b.score as number))[0];
  return weakest ? `Weakest: ${weakest.name.toLowerCase()}` : "n/a";
}

const REDEEM: Record<string, string> = { instant: "Instant", "same-day": "Same day", daily: "Daily", t2: "T+2", weekly: "Weekly" };

export function toAssetRow(r: AssetRating): AssetRow {
  return {
    symbol: r.symbol,
    name: r.profile.name,
    issuer: r.profile.issuer,
    grade: r.grade,
    gradeIndex: r.gradeIndex,
    score: r.score,
    ltv: r.ltv,
    redemption: REDEEM[r.profile.redemption] ?? r.profile.redemption,
    onStellar: r.profile.stellarUsd,
    eligible: r.eligible,
  };
}

/** Lowercases a cap's first word for use mid-sentence, unless it opens with a name, a symbol or a figure. */
export function midSentence(reason: string) {
  return /^(Pool|No|Backstop|Price|Collateral|Oracle|Exploited|Protocol)\b/.test(reason) ? `${reason.charAt(0).toLowerCase()}${reason.slice(1)}` : reason;
}

/** One plain sentence on why a market has its grade. */
export function rationale(m: MarketRating) {
  const measured = m.factors.filter((f) => f.measured && f.score !== null);
  const weakest = measured.slice().sort((a, b) => (a.score as number) - (b.score as number))[0];
  const strongest = measured.slice().sort((a, b) => (b.score as number) - (a.score as number))[0];
  const cap = bindingCaps(m)[0];
  if (cap) {
    const tail = m.rawScore !== m.score ? ` Without the cap the weighted score would be ${m.rawScore}.` : "";
    return `Held to ${m.grade} because ${midSentence(cap.reason)}.${tail}`;
  }
  return `Scores ${m.score} of 100. ${strongest.name} is the strongest factor at ${Math.round(strongest.score as number)}, and ${weakest.name.toLowerCase()} the weakest at ${Math.round(weakest.score as number)}.`;
}
