"use client";

import { useState } from "react";
import { Segmented } from "@/components/ui";
import { fmtUsd } from "@/lib/format";
import { axisTop, type Span } from "@/lib/stats";

type Measure = "count" | "usd";
const whole = (n: number) => n.toLocaleString("en-US");
const compact = (n: number) => (n >= 10_000 ? `${+(n / 1000).toFixed(1)}K` : whole(n));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Written by hand: browsers and the server do not agree on how a locale joins a date and a time. */
const time = (t: number, day = true) => {
  const d = new Date(t);
  const clock = d.toISOString().slice(11, 16);
  return day ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${clock}` : clock;
};

const every = (step: number) => {
  if (step === 1) return "a minute";
  if (step < 60) return `every ${step} minutes`;
  if (step === 60) return "an hour";
  return step === 1440 ? "a day" : step < 1440 ? `every ${step / 60} hours` : `every ${step / 1440} days`;
};

/** Use over time: the last hour or the busiest one by the minute, or everything. One measure at a time, so there is one axis. */
export function UseOverTime({ last, busy, all }: { last: Span; busy: Span; all: Span }) {
  const [range, setRange] = useState<"last" | "busy" | "all">(last.cols.length ? "last" : "busy");
  const { cols, step } = { last, busy, all }[range];
  const [by, setBy] = useState<Measure>("count");
  const [at, setAt] = useState<number | null>(null);
  const show = (n: number) => (by === "count" ? compact(n) : fmtUsd(n));
  const top = axisTop(Math.max(...cols.map((c) => c[by])));
  const each = every(step);
  const most = Math.max(...cols.map((c) => c[by]));
  const hot = at === null ? null : cols[at];
  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(cols.length - 1, Math.floor(((e.clientX - b.left) / b.width) * cols.length))));
  };

  return (
    <figure className="card mt-6 p-5 sm:p-7">
      <figcaption className="flex flex-wrap items-center justify-between gap-4">
        <span className="text-[17px] font-semibold">
          {by === "count" ? "Transactions" : "Volume"} {each}
        </span>
        <div className="flex flex-wrap gap-2">
          {all.step > 1 && (
            <Segmented
              id="use-range"
              value={range}
              onChange={(r) => (setAt(null), setRange(r))}
              options={[
                ...(last.cols.length ? [{ value: "last" as const, label: "Last hour" }] : []),
                { value: "busy", label: "Busiest hour" },
                { value: "all", label: "All" },
              ]}
            />
          )}
        <Segmented
          id="use-measure"
          value={by}
          onChange={setBy}
          options={[
            { value: "count", label: "Transactions" },
            { value: "usd", label: "Volume" },
          ]}
        />
        </div>
      </figcaption>
      <div className="mt-6 flex gap-3">
        <div className="num flex h-[200px] flex-none flex-col justify-between text-right text-[12px] leading-none text-fg-3" aria-hidden>
          <span className="-translate-y-1/2">{show(top)}</span>
          <span>{show(top / 2)}</span>
          <span className="translate-y-1/2">{show(0)}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div
            className="relative h-[200px] touch-pan-y"
            role="img"
            aria-label={`${by === "count" ? "Transactions" : "Volume"} ${each}. The same figures are in the table below.`}
            onPointerMove={pick}
            onPointerDown={pick}
            onPointerLeave={() => setAt(null)}
          >
            {[0, 50, 100].map((y) => (
              <span key={y} className="absolute inset-x-0 h-px bg-line" style={{ top: `${y}%` }} />
            ))}
            <div className="absolute inset-0 flex items-end gap-[2px]">
              {cols.map((c, i) => (
                <span key={c.t} className="flex h-full min-w-0 flex-1 items-end justify-center">
                  <span
                    className={`w-full max-w-[24px] rounded-t-[4px] bg-brand transition-opacity ${at === null || at === i ? "" : "opacity-40"}`}
                    style={{ height: `${(c[by] / top) * 100}%`, minHeight: c[by] ? 2 : 0 }}
                  />
                </span>
              ))}
            </div>
            {hot && at !== null && (
              <div
                className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-md bg-surface px-3.5 py-2.5 text-[13px] text-fg-2 shadow-float"
                style={at < cols.length / 2 ? { left: `calc(${((at + 1) / cols.length) * 100}% + 6px)` } : { right: `calc(${(1 - at / cols.length) * 100}% + 6px)` }}
              >
                <b className="num block text-[15px] text-fg">{whole(hot.count)} transactions</b>
                <span className="num block">{fmtUsd(hot.usd)} moved</span>
                <span className="block text-fg-3">
                  {time(hot.t)} UTC
                </span>
              </div>
            )}
          </div>
          <div className="mt-3 flex justify-between text-[12px] text-fg-3" aria-hidden>
            <span>{time(cols[0].t)}</span>
            {cols.length > 1 && <span>{time(cols[cols.length - 1].t)} UTC</span>}
          </div>
        </div>
      </div>
      <div className="mt-6 max-h-[340px] overflow-auto border-t border-line" tabIndex={0} role="region" aria-label="Use over time, as a table">
        <table className="w-full text-[14px]" aria-label={`Use ${each}`}>
          <thead className="sticky top-0 z-[1] bg-surface text-left text-fg-3">
            <tr>
              <th className="py-2.5 pr-4 font-medium">Time, UTC</th>
              <th className="w-[45%] py-2.5 font-medium max-sm:hidden" aria-hidden />
              <th className="py-2.5 pl-4 text-right font-medium">Transactions</th>
              <th className="py-2.5 pl-4 text-right font-medium">Volume</th>
            </tr>
          </thead>
          <tbody>
            {/* Newest first. Quiet spells are on the chart; as rows they would only be zeros. */}
            {cols
              .filter((c) => c.count > 0)
              .reverse()
              .map((c) => (
                <tr key={c.t} className="border-t border-line">
                  <td className="num whitespace-nowrap py-2 pr-4 text-fg-2">{time(c.t, step >= 60 || range === "all")}</td>
                  <td className="max-sm:hidden" aria-hidden>
                    <span className="block h-1.5 rounded-full bg-brand" style={{ width: `${Math.max(1, (c[by] / most) * 100)}%` }} />
                  </td>
                  <td className="num py-2 pl-4 text-right">{whole(c.count)}</td>
                  <td className="num py-2 pl-4 text-right">{fmtUsd(c.usd)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
