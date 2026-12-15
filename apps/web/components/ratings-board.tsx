"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { GRADES, type Grade } from "@/lib/rater/types";
import { GradeLetter, gradeHex } from "./grade";

export interface BoardRow {
  id: string;
  name: string;
  protocol: string;
  grade: Grade;
  gradeIndex: number;
  score: number;
  apy: number;
  supplied: number;
  utilization: number;
  cover: number | null;
  status: string;
  capped: boolean;
}

type SortKey = "grade" | "apy" | "supplied" | "utilization" | "cover";

const fmtUsd = (n: number) =>
  n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`;
const pct = (n: number, d = 2) => `${(n * 100).toFixed(d)}%`;

export function RatingsBoard({ rows }: { rows: BoardRow[] }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "grade", dir: -1 });
  const [only, setOnly] = useState<Grade | null>(null);

  const counts = useMemo(() => {
    const c = Object.fromEntries(GRADES.map((g) => [g, 0])) as Record<Grade, number>;
    rows.forEach((r) => (c[r.grade] += 1));
    return c;
  }, [rows]);

  const sorted = useMemo(() => {
    const val = (r: BoardRow) =>
      sort.key === "grade"
        ? r.gradeIndex * 1000 + r.score
        : sort.key === "apy"
          ? r.apy
          : sort.key === "supplied"
            ? r.supplied
            : sort.key === "utilization"
              ? r.utilization
              : (r.cover ?? Number.POSITIVE_INFINITY);
    return rows
      .filter((r) => !only || r.grade === only)
      .slice()
      .sort((a, b) => (val(a) - val(b)) * sort.dir);
  }, [rows, sort, only]);

  const header = (key: SortKey, label: string, align: "left" | "right" = "right") => {
    const on = sort.key === key;
    return (
      <th className={`px-3 py-3 font-normal ${align === "right" ? "text-right" : "text-left"}`} aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
        <button
          type="button"
          onClick={() => setSort({ key, dir: on ? (sort.dir === 1 ? -1 : 1) : -1 })}
          className={`inline-flex items-center gap-1 transition-colors ${on ? "text-ink" : "text-slate hover:text-ink"}`}
        >
          {label}
          <span className={`text-[10px] transition-transform ${on ? "opacity-100" : "opacity-0"} ${sort.dir === 1 ? "rotate-180" : ""}`}>▾</span>
        </button>
      </th>
    );
  };

  return (
    <div>
      {/* The grade scale doubles as a filter. */}
      <div className="grid grid-cols-8 overflow-hidden rounded-xl border border-rule bg-white/60" role="group" aria-label="Filter by grade">
        {GRADES.slice()
          .reverse()
          .map((g) => {
            const n = counts[g];
            const on = only === g;
            return (
              <button
                key={g}
                type="button"
                disabled={n === 0}
                onClick={() => setOnly(on ? null : g)}
                aria-pressed={on}
                className={`relative flex flex-col items-start gap-1 border-r border-rule px-3 py-2.5 text-left last:border-r-0 transition-colors disabled:cursor-default ${
                  on ? "bg-lavender" : n ? "hover:bg-lavender/50" : ""
                }`}
              >
                <span className={`serif-figure text-[17px] leading-none ${n ? "" : "opacity-30"}`} style={{ color: n ? gradeHex(g) : undefined }}>
                  {g}
                </span>
                <span className={`num text-xs ${n ? "text-ink-2" : "text-slate/50"}`}>{n}</span>
                {n > 0 && <span className="absolute inset-x-0 bottom-0 h-[3px]" style={{ background: gradeHex(g) }} />}
              </button>
            );
          })}
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-rule bg-white">
        <table className="w-full min-w-[860px] text-[14px]">
          <thead>
            <tr className="border-b border-rule text-slate">
              {header("grade", "Grade", "left")}
              <th className="px-3 py-3 text-left font-normal">Market</th>
              {header("apy", "Supply APY")}
              {header("supplied", "USDC supplied")}
              {header("utilization", "Utilization")}
              {header("cover", "Backstop cover")}
              <th className="px-5 py-3 text-right font-normal">Status</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r, i) => (
              <motion.tr
                key={r.id}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.25, delay: i * 0.02 }}
                className="group relative border-b border-rule/70 last:border-0 hover:bg-lavender/40"
              >
                <td className="w-[110px] px-3 py-4 pl-5">
                  <div className="flex items-baseline gap-2">
                    <GradeLetter grade={r.grade} size={26} />
                    <span className="num text-xs text-slate">{r.score}</span>
                  </div>
                </td>
                <td className="px-3 py-4">
                  <Link href={`/markets/${r.id}`} className="after:absolute after:inset-0">
                    <span className="font-medium text-ink group-hover:underline group-hover:decoration-indigo">{r.name}</span>
                  </Link>
                  <span className="mt-0.5 block text-xs text-slate">
                    {r.protocol}
                    {r.capped && <span className="ml-2 text-weak">capped</span>}
                  </span>
                </td>
                <td className="num px-3 py-4 text-right font-medium">{pct(r.apy)}</td>
                <td className="num px-3 py-4 text-right text-ink-2">{fmtUsd(r.supplied)}</td>
                <td className="px-3 py-4 text-right">
                  <div className="ml-auto flex w-[120px] items-center justify-end gap-2">
                    <div className="h-1 w-14 overflow-hidden rounded-full bg-paper-2">
                      <div
                        className={`h-full rounded-full ${r.utilization > 0.9 ? "bg-weak" : r.utilization > 0.8 ? "bg-fair" : "bg-indigo"}`}
                        style={{ width: `${Math.min(100, r.utilization * 100)}%` }}
                      />
                    </div>
                    <span className="num w-12 text-ink-2">{pct(r.utilization, 1)}</span>
                  </div>
                </td>
                <td className={`num px-3 py-4 text-right ${r.cover !== null && r.cover < 0.05 ? "text-weak" : "text-ink-2"}`}>
                  {r.cover === null ? "no debt" : pct(r.cover, 1)}
                </td>
                <td className={`px-5 py-4 text-right ${r.status === "Active" ? "text-ink-2" : "text-weak"}`}>{r.status}</td>
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
