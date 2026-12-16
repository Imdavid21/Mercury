import { backstopCover, statusLabel } from "@/lib/rater/score";
import type { MarketRating } from "@/lib/rater/types";

export interface Finding {
  headline: string;
  body: string;
  href?: string;
}

const usd = (n: number) => (n >= 999.5e6 ? `$${(n / 1e9).toFixed(2)}B` : n >= 999.5e3 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`);
const share = (n: number) => (n > 0.995 && n < 1 ? "Over 99%" : n > 0 && n < 0.005 ? "Under 1%" : `${Math.round(n * 100)}%`);

/** Plain statements the current board supports, each one checkable against /api/markets. */
export function findings(ms: MarketRating[]): Finding[] {
  if (!ms.length) return [];
  const total = ms.reduce((a, m) => a + m.inputs.market.suppliedUsd, 0) || 1;
  const sub = ms.filter((m) => m.gradeIndex < 4);
  const subUsd = sub.reduce((a, m) => a + m.inputs.market.suppliedUsd, 0);
  const iced = ms.filter((m) => statusLabel(m.inputs.status) !== "Active");
  const thin = ms.filter((m) => backstopCover(m.inputs) < 0.05);
  const sized = ms.filter((m) => m.inputs.market.suppliedUsd >= 250_000);
  const best = (sized.length ? sized : ms).slice().sort((a, b) => b.gradeIndex * 1000 + b.score - (a.gradeIndex * 1000 + a.score))[0];
  const out: Finding[] = [];
  out.push({
    headline: `${share(subUsd / total)} of rated USDC sits below BBB`,
    body: `${usd(subUsd)} across ${sub.length} of ${ms.length} markets. A Prime or Core vault would lend to none of them.`,
  });
  if (iced.length)
    out.push({
      headline: `${iced.length} pool${iced.length > 1 ? "s have" : " has"} borrowing paused`,
      body: `${iced.map((m) => m.inputs.poolName).join(", ")}. Lenders can still withdraw, but the rate no longer responds to demand.`,
      href: `/markets/${iced[0].id}`,
    });
  if (thin.length)
    out.push({
      headline: `${thin.length} market${thin.length > 1 ? "s" : ""} with a backstop under 5% of borrowing`,
      body: "The backstop absorbs bad debt before lenders do. Under 5% cover, Mercury caps the grade at BB.",
      href: `/markets/${thin[0].id}`,
    });
  out.push({
    headline: `${best.inputs.poolName} rates highest${sized.length ? " of the markets over $250K" : ""}, at ${best.grade}`,
    body: `${usd(best.inputs.market.suppliedUsd)} of USDC supplied at ${(best.inputs.market.supplyApy * 100).toFixed(2)}% APY, on ${best.inputs.protocol}.`,
    href: `/markets/${best.id}`,
  });
  return out.slice(0, 4);
}
