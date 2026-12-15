import type { FactorResult, MarketRating } from "@/lib/rater/types";

const SHADES = ["#5b65dc", "#2a3190", "#8a92e8", "#122056", "#b3b8f2"];

/**
 * How the score is built: each scored factor's contribution as a segment of one 0 to 100 bar,
 * with the grade cap marked where one applies.
 */
export function ScoreBuild({ m }: { m: MarketRating }) {
  const scored = m.factors.filter((f): f is FactorResult & { score: number } => f.measured && f.score !== null);
  const totalWeight = scored.reduce((a, f) => a + f.weight, 0);
  const parts = scored.map((f, i) => ({
    name: f.name,
    weight: Math.round((f.weight / totalWeight) * 1000) / 10,
    score: Math.round(f.score),
    points: (f.weight * f.score) / totalWeight,
    color: SHADES[i % SHADES.length],
  }));
  const capped = m.score < m.rawScore;

  return (
    <figure>
      <div className="relative h-11 w-full overflow-hidden rounded-lg bg-paper-2">
        <div className="flex h-full">
          {parts.map((p) => (
            <div
              key={p.name}
              className="h-full border-r border-white/70 last:border-r-0"
              style={{ width: `${p.points}%`, background: p.color }}
              title={`${p.name}: ${p.points.toFixed(1)} points`}
            />
          ))}
        </div>
        {capped && (
          <div className="absolute inset-y-0 border-l-2 border-dashed border-bad" style={{ left: `${m.score}%` }} aria-hidden="true" />
        )}
      </div>
      <div className="num mt-2 flex justify-between text-xs text-slate">
        <span>0</span>
        <span>
          Weighted score {m.rawScore}
          {capped ? `, capped to ${m.score}` : ""}
        </span>
        <span>100</span>
      </div>
      <figcaption className="mt-5 grid gap-x-8 gap-y-2 sm:grid-cols-2">
        {parts.map((p) => (
          <div key={p.name} className="flex items-center justify-between gap-4 border-b border-rule/70 pb-2 text-sm">
            <span className="flex items-center gap-2.5 text-ink-2">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
              {p.name}
            </span>
            <span className="num text-ink">
              {p.score} <span className="text-slate">× {p.weight}% = {p.points.toFixed(1)}</span>
            </span>
          </div>
        ))}
      </figcaption>
    </figure>
  );
}
