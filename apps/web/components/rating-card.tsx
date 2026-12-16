"use client";

import { motion } from "motion/react";
import { GRADES, type Grade } from "@/lib/rater/types";
import { gradeHex } from "./grade";
import { Meter, Ticker, rise, spring } from "./ui";

export interface CardFactor {
  name: string;
  score: number | null;
  weight: number;
  note: string;
}

const toneFor = (s: number | null) => (s === null ? "#9aa0b8" : s >= 75 ? "#2e7d5b" : s >= 50 ? "#5b65dc" : s >= 25 ? "#946a10" : "#b4532a");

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
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={spring}
        className="relative overflow-hidden rounded-[18px] border border-rule bg-white p-7"
      >
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-[0.12] blur-3xl"
          style={{ background: color }}
          aria-hidden
        />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            <span className="serif-figure block text-[92px] font-medium leading-[0.9] tracking-[-0.03em] sm:text-[112px]" style={{ color }}>
              {grade}
            </span>
            <span className="mt-3 block text-[13.5px] text-slate">
              {rawScore !== score ? `Capped from a weighted ${rawScore}` : "No cap applies"}
            </span>
          </div>
          <div className="text-right">
            <b className="serif-figure block text-[48px] font-medium leading-none text-ink">
              <Ticker value={score} format={(v) => Math.round(v).toString()} />
              <span className="text-[22px] text-slate"> / 100</span>
            </b>
            <span className="text-[14px] text-ink-2">methodology score</span>
          </div>
        </div>

        <div className="relative mt-7 grid grid-cols-8 gap-1" role="img" aria-label={`Grade ${grade} on a scale from D to AAA`}>
          {GRADES.map((g, i) => (
            <motion.div
              key={g}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring, delay: i * 0.025 }}
              className={`rounded-md py-[7px] text-center text-[11.5px] font-semibold ${g === grade ? "bg-ink text-white" : "bg-paper text-slate/70"}`}
            >
              {g}
            </motion.div>
          ))}
        </div>

        <div className="relative mt-6 flex flex-wrap gap-x-9 gap-y-4">
          {stats.map((s) => (
            <div key={s.label}>
              <b className="block text-[20px] font-semibold tabular-nums tracking-[-0.02em] text-ink">{s.value}</b>
              <span className="text-[13px] text-slate">{s.label}</span>
            </div>
          ))}
        </div>

        {flags.length > 0 && (
          <div className="relative mt-5 flex flex-wrap gap-2">
            {flags.map((f) => (
              <span key={f} className="rounded-full border border-weak/30 px-2.5 py-1 text-[12.5px] text-weak">
                {f}
              </span>
            ))}
          </div>
        )}
      </motion.div>

      <div className="mt-3 grid grid-cols-2 gap-2.5 md:grid-cols-3">
        {factors.map((f, i) => (
          <motion.div
            key={f.name}
            variants={rise}
            initial="hidden"
            animate="show"
            custom={i + 2}
            className="flex flex-col gap-1.5 rounded-[14px] border border-rule bg-white px-[18px] py-4"
          >
            <span className="text-[13px] text-ink-2">{f.name}</span>
            <b className="serif-figure text-[30px] font-medium leading-[1.1]" style={{ color: toneFor(f.score) }}>
              {f.score === null ? "n/a" : Math.round(f.score)}
            </b>
            <Meter score={f.score} color={toneFor(f.score)} />
            <em className="text-[12.5px] not-italic text-slate">{f.note}</em>
          </motion.div>
        ))}
      </div>
    </>
  );
}
