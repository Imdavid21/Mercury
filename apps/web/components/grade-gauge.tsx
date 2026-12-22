"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { fmtPct, fmtUsd } from "@/lib/format";
import { GRADES, type Grade } from "@/lib/rater/types";
import { gradeHex } from "./grade";
import Counter from "./reactbits/Counter";
import LiquidChrome from "./reactbits/LiquidChrome";

export interface GaugeMarket {
  id: string;
  name: string;
  grade: Grade;
  gradeIndex: number;
  score: number;
  apy: number;
  supplied: number;
}

/** Where a score sits in the glass, as a percentage of its height. The lowest floor still leaves a shallow pool. */
const BASE = 8;
const SPAN = 84;
const rise = (score: number) => BASE + (Math.max(0, Math.min(100, score)) * SPAN) / 100;
/** D is a state, not a score band, so the lowest floor on offer is CCC. */
const FLOORS = GRADES.map((_, i) => i).slice(1);

/**
 * The grade floor as a level of mercury in a glass. Raise it and the markets below go under: the figures beside it
 * show what still clears, what it pays, which vault lends at that floor and what a loan allows against that grade.
 * Every figure comes from the same read as the board.
 */
export function GradeGauge({
  markets,
  vaults,
  ltv,
  minScore,
}: {
  markets: GaugeMarket[];
  /** Vault name by the grade index of its floor. */
  vaults: Record<number, string>;
  /** Loan limit by grade index, as a fraction of collateral value. */
  ltv: number[];
  /** Lowest score that earns each grade, by grade index. */
  minScore: number[];
}) {
  const [floor, setFloor] = useState(GRADES.indexOf("BBB"));
  const [hover, setHover] = useState<string | null>(null);
  const glass = useRef<HTMLDivElement>(null);
  const radios = useRef<Record<number, HTMLButtonElement | null>>({});
  const dragging = useRef(false);

  const grade = GRADES[floor];
  const level = rise(minScore[floor]);
  const clear = markets.filter((m) => m.gradeIndex >= floor);
  const usd = clear.reduce((a, m) => a + m.supplied, 0);
  const apy = usd > 0 ? clear.reduce((a, m) => a + m.apy * m.supplied, 0) / usd : null;
  const shown = markets.find((m) => m.id === hover);

  const move = (to: number) => {
    const i = Math.max(FLOORS[0], Math.min(GRADES.length - 1, to));
    setFloor(i);
    radios.current[i]?.focus();
  };

  /** The floor whose line is nearest to a pointer position inside the glass. */
  const floorAt = (clientY: number) => {
    const box = glass.current?.getBoundingClientRect();
    if (!box) return floor;
    const at = (1 - (clientY - box.top) / box.height) * 100;
    return FLOORS.reduce((best, i) => (Math.abs(rise(minScore[i]) - at) < Math.abs(rise(minScore[best]) - at) ? i : best), FLOORS[0]);
  };

  return (
    <section className="relative isolate flex flex-col items-center gap-8 sm:flex-row sm:items-stretch sm:gap-6" aria-labelledby="gauge-title">
      <div className="flex flex-none">
        <div className="gauge-glow relative w-[176px] rounded-[44px] border border-white/30 p-2 sm:w-[198px]">
          <div
            ref={glass}
            className="relative h-[380px] cursor-ns-resize touch-pan-y select-none overflow-hidden rounded-[36px] bg-[#040604] sm:h-[440px]"
            onPointerDown={(e) => {
              if ((e.target as Element).closest("a")) return;
              dragging.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              setFloor(floorAt(e.clientY));
            }}
            onPointerMove={(e) => {
              if (dragging.current) setFloor(floorAt(e.clientY));
            }}
            onPointerUp={() => (dragging.current = false)}
            onPointerCancel={() => (dragging.current = false)}
          >
            <div
              className="gauge-rise absolute inset-0 transition-[clip-path] duration-500 ease-out motion-reduce:transition-none"
              style={{ clipPath: `inset(${100 - level}% 0 0 0)`, background: "linear-gradient(160deg, #f2f6f2 0%, #7e8c81 28%, #e6f2e7 48%, #4d5850 72%, #cfe6d2 100%)" }}
              aria-hidden
            >
              <LiquidChrome color="#cdeed1" speed={0.22} amplitude={0.34} frequencyX={2.6} frequencyY={3.4} thickness={1.2} roughness={0.22} tilt={0.6} />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-brand/30 via-transparent to-transparent" />
            </div>
            <div
              aria-hidden
              className="gauge-line pointer-events-none absolute inset-x-0 h-px bg-white transition-[bottom] duration-500 ease-out motion-reduce:transition-none"
              style={{ bottom: `${level}%`, boxShadow: "0 0 14px 2px rgb(182 242 187 / 0.75)" }}
            />
            <div aria-hidden className="pointer-events-none absolute inset-0 opacity-50" style={{ background: "repeating-linear-gradient(to bottom, rgb(0 0 0 / 0.5) 0 1px, transparent 1px 4px)" }} />
            <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(105deg, transparent 38%, rgb(255 255 255 / 0.09) 50%, transparent 62%)" }} />

            <ul aria-label="Markets by score">
              {markets.map((m, i) => {
                const on = m.gradeIndex >= floor;
                const active = hover === m.id;
                return (
                  <li key={m.id}>
                    <Link
                      href={`/markets/${m.id}`}
                      aria-label={`${m.name}, rated ${m.grade}, score ${m.score}${on ? "" : `, below ${grade}`}`}
                      onMouseEnter={() => setHover(m.id)}
                      onMouseLeave={() => setHover(null)}
                      onFocus={() => setHover(m.id)}
                      onBlur={() => setHover(null)}
                      className="absolute grid h-7 w-7 -translate-x-1/2 place-items-center rounded-full"
                      style={{ left: `${markets.length > 1 ? 13 + (i * 74) / (markets.length - 1) : 50}%`, bottom: `calc(${rise(m.score)}% - 14px)` }}
                    >
                      <span
                        className="block rounded-full transition-[transform,background-color,box-shadow] duration-200"
                        style={{
                          width: 12,
                          height: 12,
                          transform: active ? "scale(1.5)" : undefined,
                          background: on ? gradeHex(m.grade) : "rgb(0 0 0 / 0.6)",
                          boxShadow: on ? "0 0 0 2px rgb(0 0 0 / 0.55)" : "0 0 0 1.5px rgb(255 255 255 / 0.7)",
                        }}
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        <div
          role="radiogroup"
          aria-labelledby="gauge-title"
          className="relative my-2 w-[58px]"
          onKeyDown={(e) => {
            const to = { ArrowUp: floor + 1, ArrowRight: floor + 1, ArrowDown: floor - 1, ArrowLeft: floor - 1, Home: FLOORS[0], End: GRADES.length - 1 }[e.key];
            if (to === undefined) return;
            e.preventDefault();
            move(to);
          }}
        >
          {FLOORS.map((i) => (
            <button
              key={GRADES[i]}
              ref={(el) => {
                radios.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={i === floor}
              tabIndex={i === floor ? 0 : -1}
              onClick={() => setFloor(i)}
              className="group absolute left-0 flex h-7 items-center gap-1.5"
              style={{ bottom: `calc(${rise(minScore[i])}% - 14px)` }}
            >
              <span aria-hidden className={`h-px transition-all ${i === floor ? "w-3 bg-white" : "w-2 bg-white/35 group-hover:bg-white"}`} />
              <span className={`rounded-full px-2 py-1 text-[12px] font-bold leading-none transition-colors ${i === floor ? "bg-white text-black" : "text-fg-2 group-hover:text-fg"}`}>{GRADES[i]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex w-full min-w-0 flex-col justify-center">
        <h2 id="gauge-title" className="text-[22px] font-bold tracking-[-0.03em]">
          Set a grade floor
        </h2>
        <p className="mt-1 text-[15px] text-fg-2">Drag the level or pick a grade.</p>
        <p className="display mt-6 text-[64px] sm:text-[72px]" style={{ color: gradeHex(grade) }} aria-hidden>
          {grade}
        </p>
        <p className="mt-3 min-h-[66px] text-[15px] leading-snug text-fg-2" aria-live="polite">
          {shown ? (
            <>
              <b className="font-semibold text-fg">{shown.name}</b>: {shown.grade}, score {shown.score}, {fmtPct(shown.apy)} APY, {fmtUsd(shown.supplied)} supplied.
            </>
          ) : markets.length === 0 ? (
            "Mainnet could not be read just now, so no markets are drawn."
          ) : (
            <>
              <b className="font-semibold text-fg">
                {clear.length} of {markets.length}
              </b>{" "}
              markets clear {grade}
              {clear.length ? `, holding ${fmtUsd(usd)}.` : "."} Each dot opens its market.
            </>
          )}
        </p>
        <dl className="mt-4 divide-y divide-line border-t border-line">
          <div className="flex items-baseline justify-between gap-3 py-3">
            <dt className="text-[15px] text-fg-2">Supply APY</dt>
            <dd className={`figure text-[22px] leading-none ${apy === null ? "text-fg-3" : "text-brand"}`}>
              {apy === null ? "None" : <Counter value={apy * 100} decimals={2} suffix="%" fontSize="1em" intro={false} duration={0.6} />}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 py-3">
            <dt className="text-[15px] text-fg-2">Vault</dt>
            <dd className="text-[18px] font-bold leading-none">
              {vaults[floor] ? (
                <Link href="/earn" className="underline decoration-line-2 underline-offset-4 hover:text-brand">
                  {vaults[floor]}
                </Link>
              ) : (
                <span className="text-fg-3">None</span>
              )}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 py-3">
            <dt className="text-[15px] text-fg-2">Loan limit</dt>
            <dd className={`figure text-[22px] leading-none ${ltv[floor] ? "text-fg" : "text-fg-3"}`}>
              {ltv[floor] ? <Counter value={Math.round(ltv[floor] * 100)} suffix="%" fontSize="1em" intro={false} duration={0.6} /> : "None"}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
