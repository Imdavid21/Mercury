"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { money } from "@/lib/format";
import { GRADES, type Grade } from "@/lib/rater/types";
import { TokenIcon } from "./token-icon";
import { spring } from "./ui";

export interface PlannerAsset {
  symbol: string;
  grade: Grade;
  /** Reference price in USDC. */
  price: number;
}

const tone = (g: Grade) => (GRADES.indexOf(g) >= 5 ? "text-good" : g === "BBB" ? "text-fg" : "text-weak");

/**
 * Works a loan out before anyone signs in, with the desk contract's own arithmetic: the limit is the collateral's
 * value times the loan-to-value its grade allows, and the liquidation line sits a fixed buffer above that.
 * Changing the grade shows what a downgrade does to a loan that was safe a moment ago.
 */
export function LoanPlanner({
  assets,
  ltvBps,
  liqBufferBps,
  rateBps,
}: {
  assets: PlannerAsset[];
  /** Loan-to-value in basis points for each grade, D to AAA, as the desk contract holds it. */
  ltvBps: number[];
  liqBufferBps: number;
  rateBps: number | null;
}) {
  const [sym, setSym] = useState(assets[0]?.symbol ?? "");
  const [tokens, setTokens] = useState("10000");
  const [use, setUse] = useState(80);
  const asset = assets.find((a) => a.symbol === sym) ?? assets[0];
  const real = GRADES.indexOf(asset?.grade ?? "D");
  const [whatIf, setWhatIf] = useState<number | null>(null);
  const grade = whatIf ?? real;

  if (!asset) return null;
  const value = (Number(tokens) || 0) * asset.price;
  const ltvAt = (g: number) => (ltvBps[g] ?? 0) / 10_000;
  const limitAt = (g: number) => value * ltvAt(g);
  const lineAt = (g: number) => (ltvAt(g) > 0 ? value * (ltvAt(g) + liqBufferBps / 10_000) : 0);
  // The loan is sized against the asset's real grade. The grade picker then moves the lines under it.
  const loan = limitAt(real) * (use / 100);
  const limit = limitAt(grade);
  const line = lineAt(grade);
  const cut = grade < real;
  const liquidatable = loan > 0 && loan > line;
  const over = loan > limit && !liquidatable;
  const cushion = line > 0 && loan > 0 ? Math.max(0, 1 - loan / line) : null;
  const pct = (n: number) => `${value > 0 ? Math.min(100, (n / value) * 100) : 0}%`;
  // Grades the desk lends against, plus the first one it does not, to show the cliff.
  const steps = GRADES.map((g, i) => ({ g, i })).filter(({ i }) => ltvAt(i) > 0 || ltvAt(i + 1) > 0).reverse();

  return (
    <section className="card p-6 sm:p-7" aria-label="Plan a loan">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div>
          <h2 className="text-[22px] font-bold tracking-[-0.03em]">Plan a loan</h2>
          <p className="mt-1 text-[14px] text-fg-2">The same sums the desk contract does. Nothing is signed here.</p>
        </div>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Collateral">
          {assets.map((a) => (
            <button
              key={a.symbol}
              type="button"
              role="radio"
              aria-checked={a.symbol === asset.symbol}
              onClick={() => {
                setSym(a.symbol);
                setWhatIf(null);
              }}
              className={`flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3.5 text-[15px] font-semibold transition-colors ${a.symbol === asset.symbol ? "bg-white text-black" : "bg-fill text-fg-2 hover:bg-fill-2"}`}
            >
              <TokenIcon symbol={a.symbol} size={24} />
              {a.symbol}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        <label className="block">
          <span className="text-[14px] text-fg-2">Collateral posted</span>
          <span className="well mt-2 flex items-center gap-3 px-5">
            <input
              inputMode="decimal"
              value={tokens}
              onChange={(e) => setTokens(e.target.value.replace(/[^\d.]/g, ""))}
              className="num h-14 w-full min-w-0 bg-transparent text-[24px] font-bold tracking-[-0.03em] text-fg outline-none"
              aria-label={`${asset.symbol} posted`}
            />
            <span className="shrink-0 text-[15px] text-fg-2">{asset.symbol}</span>
          </span>
          <span className="num mt-2 block text-[13px] text-fg-3">
            Worth {money(value)} USDC at {asset.price < 0.1 ? asset.price.toFixed(4) : asset.price.toFixed(2)}
          </span>
        </label>
        <label className="block">
          <span className="flex justify-between text-[14px] text-fg-2">
            <span>Borrowed</span>
            <span>{use}% of the limit</span>
          </span>
          <span className="well mt-2 flex h-14 items-center px-5">
            <span className="num text-[24px] font-bold tracking-[-0.03em]">{money(loan)}</span>
            <span className="ml-auto text-[15px] text-fg-2">USDC</span>
          </span>
          <input type="range" min={0} max={100} step={5} value={use} onChange={(e) => setUse(Number(e.target.value))} className="range mt-3 w-full" aria-label="Share of the limit borrowed" />
        </label>
      </div>

      <div className="mt-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[14px] text-fg-2">
            {asset.symbol} is graded <b className={`font-semibold ${tone(asset.grade)}`}>{asset.grade}</b>. See the loan at another grade:
          </span>
          <div className="inline-flex rounded-full bg-fill p-1" role="radiogroup" aria-label="Grade to test">
            {steps.map(({ g, i }) => (
              <button
                key={g}
                type="button"
                role="radio"
                aria-checked={grade === i}
                onClick={() => setWhatIf(i === real ? null : i)}
                className={`relative rounded-full px-3 py-1 text-[13px] font-semibold transition-colors ${grade === i ? "text-black" : "text-fg-2 hover:text-fg"}`}
              >
                {grade === i && <motion.span layoutId="planner-grade" className="absolute inset-0 rounded-full bg-white" transition={spring} />}
                <span className="relative">{g}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="relative mt-5 h-12" aria-hidden>
          <div className="absolute inset-x-0 top-4 h-4 overflow-hidden rounded-full bg-fill">
            <motion.div className="absolute inset-y-0 left-0 bg-fill-2" animate={{ width: pct(limit) }} transition={spring} />
            <motion.div className={`absolute inset-y-0 left-0 rounded-full ${liquidatable ? "bg-bad" : over ? "bg-weak" : "bg-brand"}`} animate={{ width: pct(loan) }} transition={spring} />
          </div>
          <motion.div className="absolute top-2 h-8 w-[2px] bg-white" animate={{ left: pct(line), opacity: line > 0 ? 1 : 0 }} transition={spring} />
        </div>
        <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-5 text-[14px] sm:grid-cols-3">
          <Figure k="Limit" v={`${money(limit)}`} sub={`${Math.round(ltvAt(grade) * 100)}% of value`} />
          <Figure k="Liquidation above" v={line > 0 ? money(line) : "Any debt"} sub={line > 0 ? `${Math.round((ltvAt(grade) + liqBufferBps / 10_000) * 100)}% of value` : "No grade to lend on"} />
          <Figure k="Interest a year" v={rateBps === null ? "n/a" : money((loan * rateBps) / 10_000)} sub={rateBps === null ? "" : `${(rateBps / 100).toFixed(2)}% fixed`} />
        </dl>
      </div>

      <p role="status" className={`mt-6 rounded-lg px-4 py-3 text-[15px] ${liquidatable ? "bg-bad-tint text-bad" : over ? "bg-weak-tint text-weak" : "bg-fill text-fg-2"}`}>
        {loan <= 0
          ? "Move the slider to size a loan."
          : liquidatable
            ? `${cut ? `Cut to ${GRADES[grade]}, this` : "This"} loan is over its liquidation line by ${money(loan - line)} USDC. Anyone can repay up to half of it and take collateral at a discount, in the same block as the downgrade.`
            : over
              ? `${cut ? `Cut to ${GRADES[grade]}, the` : "The"} loan is ${money(loan - limit)} USDC over the new limit. Nothing more can be borrowed, and it is ${Math.round((cushion ?? 0) * 100)}% away from liquidation.`
              : `Safe${cut || grade > real ? ` at ${GRADES[grade]}` : ""}. The collateral can lose ${Math.round((cushion ?? 0) * 100)}% of its value before anyone can liquidate.`}
      </p>
    </section>
  );
}

function Figure({ k, v, sub }: { k: string; v: string; sub: string }) {
  return (
    <div>
      <dt className="text-fg-2">{k}</dt>
      <dd className="figure mt-1.5 text-[20px] leading-none text-fg">{v}</dd>
      <dd className="mt-1.5 text-[13px] text-fg-3">{sub}</dd>
    </div>
  );
}
