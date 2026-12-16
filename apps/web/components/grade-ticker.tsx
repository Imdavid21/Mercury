import Link from "next/link";
import type { Grade } from "@/lib/rater/types";
import { gradeHex } from "./grade";

export interface TickerItem {
  id: string;
  name: string;
  grade: Grade;
  score: number;
  delta: number | null;
}

/** Every rated market scrolling past like a quote board, each grade lit in its own colour. */
export function GradeTicker({ items }: { items: TickerItem[] }) {
  if (!items.length) return null;
  const row = (dup: boolean) =>
    items.map((m) => (
      <Link
        key={`${m.id}-${dup}`}
        href={`/markets/${m.id}`}
        aria-hidden={dup || undefined}
        tabIndex={dup ? -1 : undefined}
        className="flex flex-none items-center gap-2.5 px-6 text-[13.5px] text-fg-2 transition-colors hover:text-fg"
      >
        <span className="max-w-[16rem] truncate">{m.name}</span>
        <b className="font-semibold tabular-nums" style={{ color: gradeHex(m.grade), textShadow: `0 0 14px ${gradeHex(m.grade)}88` }}>
          {m.grade}
        </b>
        <span className="tabular-nums text-fg-3">{m.score}</span>
        {m.delta !== null && m.delta !== 0 && (
          <span className={`tabular-nums ${m.delta > 0 ? "text-good" : "text-bad"}`}>
            {m.delta > 0 ? "▲" : "▼"}
            {Math.abs(m.delta)}
          </span>
        )}
      </Link>
    ));
  return (
    <div className="relative overflow-hidden border-y border-line bg-white/[0.015] py-3 [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]">
      <div className="marquee flex w-max">
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}
