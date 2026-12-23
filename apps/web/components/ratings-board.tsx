"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { fmtPct as pct, fmtUsd } from "@/lib/format";
import type { CheckStatus, Grade } from "@/lib/rater/types";
import { GradeMark, gradeHex } from "./grade";
import { PairIcon, TokenIcon } from "./token-icon";
import { Segmented } from "./ui";

export interface BoardRow {
  id: string;
  name: string;
  protocol: string;
  logo: string | null;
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
  /** The seven SDF standards checks, in order, for the dots on the board. */
  checks: { title: string; status: CheckStatus; evidence: string }[];
  /** Set when this row comes from the last good read because its source did not answer. */
  stale?: string;
}

export interface AssetRow {
  symbol: string;
  name: string;
  issuer: string;
  grade: Grade;
  gradeIndex: number;
  score: number;
  ltv: number;
  redemption: string;
  onStellar: number | null;
  eligible: boolean;
}

type SortKey = "grade" | "apy" | "supplied" | "utilization";
type Band = "all" | "ig" | "sub";


export function ProtocolLogo({ src, name, size = 18 }: { src: string | null; name: string; size?: number }) {
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={name} width={size} height={size} className="logo flex-none rounded-xs object-cover" loading="lazy" />;
}

/** Score history as a small line, coloured by the current grade. Flat when there is one point. */
export function Spark({ points, grade, width = 72, height = 24 }: { points: number[]; grade: Grade; width?: number; height?: number }) {
  if (points.length < 2) return <span className="text-[13px] text-fg-3" title="Fewer than two published scores so far">New</span>;
  const lo = Math.min(...points) - 2;
  const hi = Math.max(...points) + 2;
  const xy = points.map((p, i) => [(i / (points.length - 1)) * width, height - ((p - lo) / (hi - lo || 1)) * height] as const);
  const d = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const last = xy[xy.length - 1];
  return (
    <svg width={width} height={height} viewBox={`-2 -2 ${width + 4} ${height + 4}`} role="img" aria-label={`Score moved from ${points[0]} to ${points[points.length - 1]}`}>
      <title>{`Published score, ${points.length} rounds: ${points[0]} to ${points[points.length - 1]}`}</title>
      <path d={d} fill="none" stroke={gradeHex(grade)} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r={2.4} fill={gradeHex(grade)} />
    </svg>
  );
}

const CHECK_DOT: Record<CheckStatus, string> = { pass: "bg-good", partial: "bg-weak", fail: "bg-bad", unknown: "bg-fill-2" };
const CHECK_WORD: Record<CheckStatus, string> = { pass: "met", partial: "partly met", fail: "not met", unknown: "not readable" };

/** Seven dots, one per area of SDF's security standards, and how many the market meets. */
export function Checks({ checks }: { checks: BoardRow["checks"] }) {
  if (!checks.length) return <span className="text-[13px] text-fg-3">n/a</span>;
  const met = checks.filter((c) => c.status === "pass").length;
  return (
    <span className="flex items-center gap-2.5" aria-label={`${met} of ${checks.length} SDF standards met`}>
      <span className="flex gap-[3px]" aria-hidden>
        {checks.map((c) => (
          <i key={c.title} title={`${c.title}: ${CHECK_WORD[c.status]}. ${c.evidence}`} className={`size-[9px] rounded-full ${CHECK_DOT[c.status]}`} />
        ))}
      </span>
      <span className="num text-[13px] text-fg-3" aria-hidden>
        {met}/{checks.length}
      </span>
    </span>
  );
}

export function RatingsBoard({ rows, assets }: { rows: BoardRow[]; assets: AssetRow[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<"markets" | "assets">("markets");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "grade", dir: -1 });
  const [band, setBand] = useState<Band>("all");
  const [proto, setProto] = useState("all");
  const [q, setQ] = useState("");
  // Markets holding under $100 are rated, but they are noise on the board until someone asks for them.
  const [withEmpty, setWithEmpty] = useState(false);
  const empty = useMemo(() => rows.filter((r) => r.supplied < 100).length, [rows]);

  const protocols = useMemo(() => [...new Set(rows.map((r) => r.protocol))].sort(), [rows]);
  const shown = useMemo(() => {
    const val = (r: BoardRow) =>
      sort.key === "grade" ? r.gradeIndex * 1e15 + r.score * 1e12 + Math.min(r.supplied, 9.99e11) : sort.key === "apy" ? r.apy : sort.key === "supplied" ? r.supplied : r.utilization;
    return rows
      .filter((r) => withEmpty || r.supplied >= 100)
      .filter((r) => (band === "all" ? true : band === "ig" ? r.gradeIndex >= 4 : r.gradeIndex < 4))
      .filter((r) => proto === "all" || r.protocol === proto)
      .filter((r) => !q || `${r.name} ${r.protocol} ${r.symbols.join(" ")}`.toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => (val(a) - val(b)) * sort.dir);
  }, [rows, sort, band, proto, q, withEmpty]);

  const head = (key: SortKey, label: string, right = true, cls = "", short = "") => {
    const on = sort.key === key;
    return (
      <th className={`${right ? "!text-right" : ""} ${cls}`} aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
        <button type="button" onClick={() => setSort({ key, dir: on ? (sort.dir === 1 ? -1 : 1) : -1 })} className={`${on ? "text-fg" : "hover:text-fg"}`}>
          {short ? (
            <>
              <span className="md:hidden">{short}</span>
              <span className="max-md:hidden">{label}</span>
            </>
          ) : (
            label
          )}
          {on ? (sort.dir < 0 ? " ↓" : " ↑") : ""}
        </button>
      </th>
    );
  };

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:px-6">
        <Segmented
          id="board-tab"
          value={tab}
          onChange={setTab}
          options={[
            { value: "markets", label: `Lending markets ${rows.length - (withEmpty ? 0 : empty)}` },
            { value: "assets", label: `Collateral assets ${assets.length}` },
          ]}
        />
        {tab === "markets" && (
          <div className="grid flex-1 grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap sm:justify-end">
            <select value={band} onChange={(e) => setBand(e.target.value as Band)} className="field !py-1.5 text-[14px]" aria-label="Grade band">
              <option value="all">All grades</option>
              <option value="ig">Investment grade</option>
              <option value="sub">Speculative</option>
            </select>
            <select value={proto} onChange={(e) => setProto(e.target.value)} className="field !py-1.5 text-[14px]" aria-label="Protocol">
              <option value="all">All protocols</option>
              {protocols.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="field w-full !py-1.5 text-[14px] max-sm:col-span-2 sm:w-44" aria-label="Search markets" />
          </div>
        )}
      </div>

      {tab === "markets" ? (
        <div className="overflow-x-auto">
          <table className="table w-full text-[15px] max-md:table-fixed md:min-w-[920px]" aria-label="Lending market ratings">
            <thead>
              <tr>
                <th className="!pl-6 max-md:!pl-5">Market</th>
                {head("grade", "Grade", false, "max-md:w-[72px]")}
                <th className="max-md:hidden">SDF standards</th>
                {head("apy", "Supply APY", true, "max-md:w-[84px] max-md:!pr-5", "APY")}
                {head("supplied", "USDC supplied", true, "max-md:hidden")}
                {head("utilization", "Utilization", true, "max-md:hidden")}
                <th className="!pr-6 max-md:hidden">Watch</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="group cursor-pointer transition-colors hover:bg-raised" onClick={() => router.push(`/markets/${r.id}`)}>
                  <td className="!pl-6 max-md:overflow-hidden max-md:!pl-5">
                    <Link href={`/markets/${r.id}`} className="flex min-w-0 items-center gap-2 md:gap-3" onClick={(e) => e.stopPropagation()}>
                      <span className="flex-none max-md:-mr-3.5 max-md:origin-left max-md:scale-[0.77]">
                        <PairIcon symbols={r.symbols} size={26} fixed />
                      </span>
                      <span className="flex min-w-0 flex-col leading-tight">
                        <b className="font-semibold text-fg group-hover:text-brand max-md:line-clamp-2 md:truncate">{r.name}</b>
                        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px] text-fg-3">
                          <ProtocolLogo src={r.logo} name={r.protocol} size={14} />
                          <span className="truncate">{r.protocol}</span>
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td>
                    <span className="flex items-center gap-2">
                      <GradeMark grade={r.grade} />
                      <span className="num text-[13px] text-fg-3 max-md:hidden">{r.score}</span>
                      {r.stale && <span className="chip !text-[12px]" title={`Source did not answer; ${r.stale}`}>Stale</span>}
                    </span>
                  </td>
                  <td className="max-md:hidden">
                    <Checks checks={r.checks} />
                  </td>
                  <td className="num text-right font-medium max-md:!pr-5">{pct(r.apy)}</td>
                  <td className="num text-right max-md:hidden">{fmtUsd(r.supplied)}</td>
                  <td className="num text-right max-md:hidden">
                    <span className="inline-flex items-center gap-2">
                      <span className="h-1.5 w-12 overflow-hidden rounded-full bg-fill">
                        <span className={`block h-full rounded-full ${r.utilization > 0.9 ? "bg-bad" : r.utilization > 0.8 ? "bg-weak" : "bg-white"}`} style={{ width: `${Math.min(100, r.utilization * 100)}%` }} />
                      </span>
                      {pct(r.utilization, 0)}
                    </span>
                  </td>
                  <td className="!pr-6 text-[13px] text-fg-2 max-md:hidden">{r.risk}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length === 0 && <p className="px-6 py-10 text-center text-fg-2">No market matches these filters.</p>}
          <p className="border-t border-line px-6 py-3.5 text-[13px] leading-relaxed text-fg-3 max-md:hidden">
            The dots read each market against seven areas of SDF&apos;s DeFi security standards, in this order: first-loss capital, oracle design, stress
            resilience, concentration, privileged roles, audits, incident history. Green is met, amber partly, red not met, grey not readable from chain.
          </p>
          {empty > 0 && (
            <p className="border-t border-line px-6 py-3.5 text-[14px] text-fg-3">
              {withEmpty ? `Showing ${empty} rated market${empty > 1 ? "s" : ""} that hold under $100.` : `${empty} more rated market${empty > 1 ? "s hold" : " holds"} under $100.`}{" "}
              <button type="button" className="font-medium text-brand hover:underline" onClick={() => setWithEmpty((v) => !v)}>
                {withEmpty ? "Hide them" : "Show them"}
              </button>
            </p>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="table w-full text-[15px] max-md:table-fixed md:min-w-[820px]" aria-label="Collateral asset ratings">
            <thead>
              <tr>
                <th className="!pl-6 max-md:!pl-5">Asset</th>
                <th className="max-md:w-[78px]">Grade</th>
                <th className="!text-right max-md:w-[104px] max-md:!pr-5">Borrow limit</th>
                <th className="!text-right max-md:hidden">On Stellar</th>
                <th className="max-md:hidden">Redemption</th>
                <th className="!pr-6 !text-right max-md:hidden" />
              </tr>
            </thead>
            <tbody>
              {assets.map((a) => (
                <tr key={a.symbol} className="group transition-colors hover:bg-raised">
                  <td className="!pl-6 max-md:overflow-hidden max-md:!pl-5">
                    <Link href={`/assets/${a.symbol}`} className="flex min-w-0 items-center gap-3">
                      <TokenIcon symbol={a.symbol} size={28} />
                      <span className="flex min-w-0 flex-col leading-tight">
                        <b className="font-semibold group-hover:text-brand">{a.symbol}</b>
                        <span className="mt-0.5 truncate text-[13px] text-fg-3">{a.issuer}</span>
                      </span>
                    </Link>
                  </td>
                  <td>
                    <span className="flex items-center gap-2">
                      <GradeMark grade={a.grade} />
                      <span className="num text-[13px] text-fg-3 max-md:hidden">{a.score}</span>
                    </span>
                  </td>
                  <td className="num text-right font-medium max-md:!pr-5">{Math.round(a.ltv * 100)}%</td>
                  <td className="num text-right max-md:hidden">{a.onStellar === null ? "Not tracked" : fmtUsd(a.onStellar)}</td>
                  <td className="text-fg-2 max-md:hidden">{a.redemption}</td>
                  <td className="!pr-6 text-right max-md:hidden">
                    {a.eligible ? (
                      <Link href={`/borrow?asset=${a.symbol}`} className="btn btn-secondary btn-sm">
                        Borrow against
                      </Link>
                    ) : (
                      <span className="text-[13px] text-fg-3">Issuer approval needed</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
