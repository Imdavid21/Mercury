import { GRADES, type Grade } from "@/lib/rater/types";
import { GradeLetter, gradeBand, isInvestmentGrade } from "./grade";
import { Bar } from "./ui";

export interface CardFactor {
  name: string;
  score: number | null;
  weight: number;
  note: string;
}

const toneFor = (s: number | null) => (s === null ? "bg-fill-2" : s >= 75 ? "bg-good" : s >= 55 ? "bg-fair" : s >= 35 ? "bg-weak" : "bg-bad");
const BAND_BG = { good: "bg-good", fair: "bg-fair", weak: "bg-weak", bad: "bg-bad" } as const;

/** The grade as the report's centrepiece, then the factors that built it. */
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
      <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div>
          <div className="flex items-end gap-4">
            <GradeLetter grade={grade} size={96} />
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
        <ul className="flex flex-col gap-1.5 border-t border-line bg-weak-tint px-6 py-4 text-[15px] sm:px-8">
          {flags.map((f) => (
            <li key={f} className="text-weak">
              {f}
            </li>
          ))}
        </ul>
      )}

      <div className="border-t border-line">
        <table className="table w-full text-[15px]" aria-label="Factor scores">
          <thead>
            <tr>
              <th className="!pl-6 sm:!pl-8">Factor</th>
              <th className="!text-right">Weight</th>
              <th className="w-[34%]">Score</th>
              <th className="hidden !pr-6 md:table-cell sm:!pr-8">Evidence</th>
            </tr>
          </thead>
          <tbody>
            {factors.map((f) => (
              <tr key={f.name}>
                <td className="!pl-6 font-semibold sm:!pl-8">{f.name}</td>
                <td className="num text-right text-fg-2">{f.weight}%</td>
                <td>
                  <div className="flex items-center gap-3">
                    <div className="flex-1">
                      <Bar score={f.score} tone={toneFor(f.score)} />
                    </div>
                    <span className="num w-8 text-right font-semibold">{f.score === null ? "n/a" : Math.round(f.score)}</span>
                  </div>
                </td>
                <td className="hidden !pr-6 text-[14px] leading-snug text-fg-2 md:table-cell sm:!pr-8">{f.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
