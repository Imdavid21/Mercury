"use client";

import { motion } from "motion/react";
import { GRADES, type Grade } from "@/lib/rater/types";
import { gradeHex } from "./grade";
import CountUp from "./reactbits/CountUp";
import SpotlightCard from "./reactbits/SpotlightCard";
import { Meter, rise, spring } from "./ui";

export interface CardFactor {
  name: string;
  score: number | null;
  weight: number;
  note: string;
}

const toneFor = (s: number | null) => (s === null ? "rgba(255, 255, 255, 0.3)" : s >= 75 ? "#45b8aa" : s >= 50 ? "#5792ff" : s >= 25 ? "#ffb13d" : "#ff8a5c");

/** The grade as the report's centrepiece: letter, place on the scale, and the numbers a lender checks first. */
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
  const color = gradeHex(grade);
  return (
    <>
      <SpotlightCard
        className="relative"
        intensity={0.1}
        style={{ "--spotlight-card-surface": "var(--color-surface)", "--spotlight-card-shadow": "inset 0 0 0 0.5px rgb(255 255 255 / 0.07)" } as React.CSSProperties}
      >
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-[0.22] blur-3xl"
          style={{ background: color }}
          aria-hidden
        />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            <span className="figure block text-[96px] leading-[0.9] tracking-[-0.05em] sm:text-[128px]" style={{ color }}>
              {grade}
            </span>
            <span className="mt-3 block text-[13.5px] text-fg-3">
              {rawScore !== score ? `Capped from a weighted ${rawScore}` : "No cap applies"}
            </span>
          </div>
          <div className="text-right">
            <b className="figure block text-[52px] leading-none text-fg">
              <CountUp to={score} duration={1.2} trigger="load" />
              <span className="text-[22px] text-fg-3"> / 100</span>
            </b>
            <span className="text-[14px] text-fg-2">methodology score</span>
          </div>
        </div>

        <div className="relative mt-7 grid grid-cols-8 gap-1" role="img" aria-label={`Grade ${grade} on a scale from D to AAA`}>
          {GRADES.map((g, i) => (
            <motion.div
              key={g}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring, delay: i * 0.025 }}
              className={`rounded-lg py-[7px] text-center text-[12px] font-medium ${g === grade ? "text-bg" : "bg-white/[0.06] text-fg-3"}`}
              style={g === grade ? { background: color } : undefined}
            >
              {g}
            </motion.div>
          ))}
        </div>

        <div className="relative mt-6 flex flex-wrap gap-x-9 gap-y-4">
          {stats.map((s) => (
            <div key={s.label}>
              <b className="block text-[22px] font-medium tabular-nums tracking-[-0.025em] text-fg">{s.value}</b>
              <span className="text-[13px] text-fg-3">{s.label}</span>
            </div>
          ))}
        </div>

        {flags.length > 0 && (
          <div className="relative mt-5 flex flex-wrap gap-2">
            {flags.map((f) => (
              <span key={f} className="rounded-full bg-weak/15 px-3 py-1 text-[13px] text-weak">
                {f}
              </span>
            ))}
          </div>
        )}
      </SpotlightCard>

      <div className="mt-3 grid grid-cols-2 gap-2.5 md:grid-cols-3">
        {factors.map((f, i) => (
          <motion.div
            key={f.name}
            variants={rise}
            initial="hidden"
            animate="show"
            custom={i + 2}
            className="card flex flex-col gap-2 px-5 py-4"
          >
            <span className="text-[13px] text-fg-2">{f.name}</span>
            <b className="figure text-[34px] leading-[1.1]" style={{ color: toneFor(f.score) }}>
              {f.score === null ? "n/a" : Math.round(f.score)}
            </b>
            <Meter score={f.score} color={toneFor(f.score)} />
            <em className="text-[12.5px] not-italic text-fg-3">{f.note}</em>
          </motion.div>
        ))}
      </div>
    </>
  );
}
