"use client";

import { useState } from "react";
import { Segmented } from "@/components/ui";
import { fmtUsd } from "@/lib/format";
import { axisTop, type HourStat } from "@/lib/stats";

type Measure = "count" | "usd";
const whole = (n: number) => n.toLocaleString("en-US");
const compact = (n: number) => (n >= 10_000 ? `${+(n / 1000).toFixed(1)}K` : whole(n));
const time = (t: number, day = true) =>
  new Date(t).toLocaleString("en-US", { timeZone: "UTC", hourCycle: "h23", hour: "2-digit", minute: "2-digit", ...(day ? { month: "short", day: "numeric" } : {}) });

/** Use over time, one column per hour or per few hours. One measure at a time, so there is one axis. */
export function Hours({ cols, step }: { cols: HourStat[]; step: number }) {
  const [by, setBy] = useState<Measure>("count");
  const [at, setAt] = useState<number | null>(null);
  const show = (n: number) => (by === "count" ? compact(n) : fmtUsd(n));
  const top = axisTop(Math.max(...cols.map((c) => c[by])));
  const each = step === 1 ? "an hour" : step === 24 ? "a day" : `every ${step} hours`;
  const span = (c: HourStat) => `${time(c.t)} to ${time(c.t + step * 3_600_000, step >= 24)} UTC`;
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
        <Segmented
          id="hours"
          value={by}
          onChange={setBy}
          options={[
            { value: "count", label: "Transactions" },
            { value: "usd", label: "Volume" },
          ]}
        />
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
      <details className="mt-5 text-[14px] text-fg-2">
        <summary className="w-fit cursor-pointer hover:text-fg">Show as a table</summary>
        <div className="mt-3 max-h-[280px] overflow-auto">
          <table className="table w-full" aria-label={`Use ${each}`}>
            <thead>
              <tr>
                <th>Time</th>
                <th className="!text-right">Transactions</th>
                <th className="!text-right">Volume</th>
              </tr>
            </thead>
            <tbody>
              {cols.map((c) => (
                <tr key={c.t}>
                  <td>{span(c)}</td>
                  <td className="num text-right">{whole(c.count)}</td>
                  <td className="num text-right">{fmtUsd(c.usd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
