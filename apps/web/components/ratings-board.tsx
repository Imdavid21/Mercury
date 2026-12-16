"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { motion } from "motion/react";
import type { Grade } from "@/lib/rater/types";
import { GradeMark } from "./grade";
import { PairIcon } from "./token-icon";
import { Segmented, spring } from "./ui";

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
  symbols: string[];
  risk: string;
}

type SortKey = "grade" | "apy" | "supplied" | "utilization";
type Band = "all" | "ig" | "sub";

const fmtUsd = (n: number) =>
  n >= 999.5e6 ? `$${(n / 1e9).toFixed(2)}B` : n >= 999.5e3 ? `$${(n / 1e6).toFixed(1)}M` : n >= 999.5 ? `$${Math.round(n / 1e3)}K` : `$${n.toFixed(0)}`;
const pct = (n: number, d = 2) => `${(n * 100).toFixed(d)}%`;

export function RatingsBoard({ rows }: { rows: BoardRow[] }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "supplied", dir: -1 });
  const [band, setBand] = useState<Band>("all");
  const [proto, setProto] = useState("all");
  const [q, setQ] = useState("");

  const protocols = useMemo(() => [...new Set(rows.map((r) => r.protocol))], [rows]);
  const shown = useMemo(() => {
    const val = (r: BoardRow) =>
      sort.key === "grade" ? r.gradeIndex * 1000 + r.score : sort.key === "apy" ? r.apy : sort.key === "supplied" ? r.supplied : r.utilization;
    return rows
      .filter((r) => band === "all" || (band === "ig") === r.gradeIndex >= 4)
      .filter((r) => proto === "all" || r.protocol === proto)
      .filter((r) => !q || `${r.name} ${r.protocol} ${r.symbols.join(" ")}`.toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => (val(a) - val(b)) * sort.dir);
  }, [rows, sort, band, proto, q]);

  const th = (key: SortKey, label: string) => {
    const on = sort.key === key;
    return (
      <button
        type="button"
        onClick={() => setSort({ key, dir: on ? (sort.dir === 1 ? -1 : 1) : -1 })}
        className={`text-right transition-colors ${on ? "text-fg" : "hover:text-fg"}`}
        aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
      >
        {label}
        {on ? (sort.dir < 0 ? " ↓" : " ↑") : ""}
      </button>
    );
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        <Segmented
          id="band"
          value={band}
          onChange={setBand}
          options={[
            { value: "all", label: "All grades" },
            { value: "ig", label: "BBB and above" },
            { value: "sub", label: "Below BBB" },
          ]}
        />
        <select
          value={proto}
          onChange={(e) => setProto(e.target.value)}
          aria-label="Protocol"
          className="field"
        >
          <option value="all">All protocols</option>
          {protocols.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search a pool or asset"
          aria-label="Search markets"
          className="field min-w-[180px] flex-1"
        />
      </div>

      <div className="flex flex-col gap-2">
        <div className="hidden h-9 grid-cols-[minmax(0,2.3fr)_80px_96px_104px_120px_minmax(0,1.3fr)] items-center gap-4 px-6 text-[13px] text-fg-3 md:grid">
          <span>Market</span>
          <button type="button" onClick={() => setSort({ key: "grade", dir: sort.key === "grade" ? (sort.dir === 1 ? -1 : 1) : -1 })} className={`text-left ${sort.key === "grade" ? "text-fg" : "hover:text-fg"}`}>
            Grade{sort.key === "grade" ? (sort.dir < 0 ? " ↓" : " ↑") : ""}
          </button>
          {th("apy", "Supply APY")}
          {th("supplied", "Supplied")}
          {th("utilization", "Utilization")}
          <span>What holds it down</span>
        </div>
        {shown.map((r, i) => (
          <motion.div
            key={r.id}
            layout
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring, delay: Math.min(i, 12) * 0.02 }}
            className="card relative overflow-hidden transition-colors duration-200 hover:bg-raised"
          >
            <Link
              href={`/markets/${r.id}`}
              className="grid min-h-[72px] grid-cols-[minmax(0,1fr)_64px_72px] items-center gap-3 px-4 py-3 md:grid-cols-[minmax(0,2.3fr)_80px_96px_104px_120px_minmax(0,1.3fr)] md:gap-4 md:px-6"
            >
              <span className="flex min-w-0 items-center gap-3.5">
                <PairIcon symbols={r.symbols} />
                <span className="flex min-w-0 flex-col leading-tight">
                  <b className="truncate font-medium text-fg">{r.name}</b>
                  <em className="text-[13px] not-italic text-fg-3">{r.protocol}</em>
                </span>
              </span>
              <GradeMark grade={r.grade} />
              <span className="text-right font-medium tabular-nums text-fg">{pct(r.apy)}</span>
              <span className="hidden text-right tabular-nums text-fg-2 md:block">{fmtUsd(r.supplied)}</span>
              <span className="hidden items-center justify-end gap-2 md:flex">
                <span className="h-1 w-12 overflow-hidden rounded-full bg-white/10">
                  <motion.span
                    className={`block h-full rounded-full ${r.utilization > 0.9 ? "bg-weak" : r.utilization > 0.8 ? "bg-fair" : "bg-brand"}`}
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.min(100, r.utilization * 100)}%` }}
                    transition={spring}
                  />
                </span>
                <span className="w-12 text-right tabular-nums text-fg-2">{pct(r.utilization, 0)}</span>
              </span>
              <span className={`hidden truncate text-[13.5px] md:block ${r.capped ? "text-weak" : "text-fg-3"}`}>{r.risk}</span>
            </Link>
          </motion.div>
        ))}
        {!shown.length && <div className="card px-5 py-10 text-center text-fg-3">No market matches. Clear the search or pick another grade band.</div>}
      </div>
    </div>
  );
}
