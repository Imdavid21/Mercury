import { GRADES, type Grade } from "@/lib/rater/types";
import { GradeLetter, gradeBand, isInvestmentGrade } from "./grade";
import { Bar } from "./ui";

export interface CardFactor {
  name: string;
  score: number | null;
  weight: number;
  /** Every reading the score was built from. */
  lines: { label: string; value: string }[];
  /** How the factor is scored. */
  note: string;
}

const toneFor = (s: number | null) => (s === null ? "bg-fill-2" : s >= 75 ? "bg-good" : s >= 55 ? "bg-fair" : s >= 35 ? "bg-weak" : "bg-bad");
const BAND_BG = { good: "bg-good", fair: "bg-fair", weak: "bg-weak", bad: "bg-bad" } as const;

/** The grade as the report's centrepiece, then the factors that built it. Each factor opens to its evidence. */
export function RatingCard({
  grade,
  score,
  stats,
  flags,
  factors,
}: {
  grade: Grade;
  score: number;
  stats: { label: string; value: string }[];
  flags: string[];
  factors: CardFactor[];
}) {
  const at = GRADES.indexOf(grade);
  return (
    <div className="card overflow-hidden">
      <div className="grid gap-6 p-5 sm:gap-8 sm:p-8 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div>
          <div className="flex items-end gap-4">
            <GradeLetter grade={grade} size={84} />
            <div className="pb-2">
              <div className="figure text-[24px] leading-none">
                {score}
                <span className="text-fg-3"> / 100</span>
              </div>
              <div className="mt-2 text-[14px] text-fg-2">{isInvestmentGrade(grade) ? "Investment grade" : "Speculative grade"}</div>
            </div>
          </div>
          <div className="mt-6 grid grid-cols-8 gap-1" aria-label={`Grade ${grade} on the scale from D to AAA`}>
            {GRADES.map((g, k) => (
              <div key={g} className="flex flex-col items-center gap-1.5">
                <i className={`h-1.5 w-full rounded-full ${k === at ? BAND_BG[gradeBand(grade)] : k < at ? "bg-fill-2" : "bg-fill"}`} />
                <span className={`text-[12px] ${k === at ? "font-bold text-fg" : "text-fg-3"}`}>{g}</span>
              </div>
            ))}
          </div>
        </div>

        <dl className="grid grid-cols-2 content-start gap-x-6 gap-y-6 sm:grid-cols-4 lg:border-l lg:border-line lg:pl-8">
          {stats.map((s) => (
            <div key={s.label}>
              <dt className="text-[14px] text-fg-2">{s.label}</dt>
              <dd className="figure mt-2 text-[24px] leading-none text-fg">{s.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {flags.length > 0 && (
        <ul className="flex flex-col gap-1.5 border-t border-line bg-weak-tint px-5 py-3.5 text-[15px] sm:py-4 sm:px-8">
          {flags.map((f) => (
            <li key={f} className="text-weak">
              {f}
            </li>
          ))}
        </ul>
      )}

      <div className="border-t border-line" role="list" aria-label="Factor scores">
        <div className="grid grid-cols-[minmax(0,1.35fr)_44px_minmax(0,1fr)_16px] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_56px_minmax(0,1.3fr)_24px] sm:gap-4 border-b border-line px-5 py-3 text-[13px] text-fg-3 sm:px-8" aria-hidden>
          <span>Factor</span>
          <span className="text-right">Weight</span>
          <span>Score</span>
          <span />
        </div>
        {factors.map((f) => (
          <details key={f.name} role="listitem" className="group border-b border-line last:border-b-0">
            <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1.35fr)_44px_minmax(0,1fr)_16px] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_56px_minmax(0,1.3fr)_24px] sm:gap-4 px-5 py-3.5 text-[15px] sm:py-4 transition-colors hover:bg-raised sm:px-8 [&::-webkit-details-marker]:hidden">
              <span className="font-semibold">{f.name}</span>
              <span className="num text-right text-fg-2">{f.weight}%</span>
              <span className="flex items-center gap-3">
                <span className="block flex-1">
                  <Bar score={f.score} tone={toneFor(f.score)} />
                </span>
                <span className="num w-7 text-right sm:w-8 font-semibold">{f.score === null ? "n/a" : Math.round(f.score)}</span>
              </span>
              <svg viewBox="0 0 16 16" className="size-4 text-fg-3 transition-transform group-open:rotate-180" aria-hidden>
                <path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </summary>
            <div className="px-5 pb-5 pt-1 sm:pb-6 sm:px-8">
              {f.lines.length > 0 && (
                <dl className="grid gap-x-10 sm:grid-cols-2">
                  {f.lines.map((l) => (
                    <div key={l.label} className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 text-[14px]">
                      <dt className="text-fg-2">{l.label}</dt>
                      <dd className="text-right font-semibold text-fg">{l.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {f.note && <p className="mt-4 max-w-[52rem] text-[14px] leading-relaxed text-fg-2">{f.note}</p>}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
