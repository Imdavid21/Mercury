"use client";

import { GRADES, type Grade } from "@/lib/rater/types";
import { GradeLetter, gradeHex, isInvestmentGrade } from "./grade";
import CountUp from "./reactbits/CountUp";
import { Meter } from "./ui";

export interface CardFactor {
  name: string;
  score: number | null;
  weight: number;
  note: string;
}

const toneFor = (s: number | null) => (s === null ? "rgba(255,255,255,0.2)" : s >= 75 ? "#3ddc97" : s >= 55 ? "#45c4d9" : s >= 35 ? "#f5a524" : "#ff5c7a");

/** The grade as the report's centrepiece, then the factors that built it. */
export function RatingCard({
  grade,
  score,
  rawScore,
  stats,
  flags,
  factors,
}: {
  grade: Grade;
  score: number;
  rawScore: number;
  stats: { label: string; value: string }[];
  flags: string[];
  factors: CardFactor[];
}) {
  const at = GRADES.indexOf(grade);
  return (
    <div className="card overflow-hidden">
      <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div>
          <div className="flex items-end gap-4">
            <GradeLetter grade={grade} size={88} className="font-semibold tracking-[-0.04em]" />
            <div className="pb-2">
              <div className="figure text-[22px] leading-none">
                <CountUp to={score} duration={1.1} />
                <span className="text-fg-3"> / 100</span>
              </div>
              <div className="mt-1.5 text-[13px] text-fg-3">{isInvestmentGrade(grade) ? "Investment grade" : "Speculative grade"}</div>
            </div>
          </div>
          <div className="mt-6 grid grid-cols-8 gap-1" aria-label={`Grade ${grade} on the scale from D to AAA`}>
            {GRADES.map((g, k) => (
              <div key={g} className="flex flex-col items-center gap-1.5">
                <i className="h-1.5 w-full rounded-full" style={{ background: k <= at ? gradeHex(grade) : "rgba(255,255,255,0.08)", opacity: k === at ? 1 : k < at ? 0.35 : 1 }} />
                <span className={`text-[11px] ${k === at ? "font-semibold text-fg" : "text-fg-3"}`}>{g}</span>
              </div>
            ))}
          </div>
          {rawScore !== score && <p className="mt-4 text-[13px] text-fg-3">Weighted score before caps: {rawScore}</p>}
        </div>

        <dl className="grid grid-cols-2 content-start gap-x-6 gap-y-5 sm:grid-cols-4 lg:border-l lg:border-line lg:pl-8">
          {stats.map((s) => (
            <div key={s.label}>
              <dd className="figure text-[22px] leading-tight text-fg">{s.value}</dd>
              <dt className="mt-1 text-[12.5px] text-fg-3">{s.label}</dt>
            </div>
          ))}
        </dl>
      </div>

      {flags.length > 0 && (
        <ul className="flex flex-col gap-1.5 border-t border-line bg-weak-tint px-6 py-4 text-[14px] sm:px-8">
          {flags.map((f) => (
            <li key={f} className="flex gap-2.5 text-fg">
              <span className="mt-[7px] h-1.5 w-1.5 flex-none rounded-full bg-weak" aria-hidden />
              {f}
            </li>
          ))}
        </ul>
      )}

      <div className="border-t border-line">
        <table className="table w-full text-[14px]">
          <thead>
            <tr>
              <th className="!pl-6 sm:!pl-8">Factor</th>
              <th className="!text-right">Weight</th>
              <th className="w-[38%]">Score</th>
              <th className="hidden !pr-6 md:table-cell sm:!pr-8">What it measures</th>
            </tr>
          </thead>
          <tbody>
            {factors.map((f) => (
              <tr key={f.name}>
                <td className="!pl-6 font-medium sm:!pl-8">{f.name}</td>
                <td className="num text-right text-fg-2">{f.weight}%</td>
                <td>
                  <div className="flex items-center gap-3">
                    <div className="flex-1">
                      <Meter score={f.score} color={toneFor(f.score)} />
                    </div>
                    <span className="num w-8 text-right text-fg-2">{f.score === null ? "n/a" : Math.round(f.score)}</span>
                  </div>
                </td>
                <td className="hidden !pr-6 text-[13px] leading-snug text-fg-2 md:table-cell sm:!pr-8">{f.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
