"use client";

import { motion } from "motion/react";
import type { Grade } from "@/lib/rater/types";
import { gradeHex } from "./grade";

export interface SealFactor {
  name: string;
  weight: number;
  score: number | null;
}

const SIZE = 240;
const C = SIZE / 2;
const R = 104;
const GAP = 0.035; // radians between segments

function arc(r: number, a0: number, a1: number) {
  const p = (a: number) => [C + r * Math.cos(a), C + r * Math.sin(a)];
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`;
}

/**
 * The rating seal: the grade in the centre, ringed by one arc per factor. Each arc's length is its
 * weight; the filled part is its score. Unscored factors show as a dotted track.
 */
export function Seal({ grade, score, factors }: { grade: Grade; score: number; factors: SealFactor[] }) {
  const total = factors.reduce((a, f) => a + f.weight, 0);
  let cursor = -Math.PI / 2;
  const color = gradeHex(grade);

  return (
    <div className="relative" style={{ width: SIZE, height: SIZE }}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width={SIZE} height={SIZE} aria-hidden="true">
        {factors.map((f, i) => {
          const span = (f.weight / total) * Math.PI * 2;
          const a0 = cursor + GAP / 2;
          const a1 = cursor + span - GAP / 2;
          cursor += span;
          const filled = f.score === null ? 0 : Math.max(0.02, f.score / 100);
          return (
            <g key={f.name}>
              <path
                d={arc(R, a0, a1)}
                fill="none"
                stroke="#dcd7cb"
                strokeWidth={10}
                strokeLinecap="butt"
                strokeDasharray={f.score === null ? "2 5" : undefined}
              />
              {f.score !== null && (
                <motion.path
                  d={arc(R, a0, a0 + (a1 - a0) * filled)}
                  fill="none"
                  stroke={i % 2 ? "#2a3190" : "#5b65dc"}
                  strokeWidth={10}
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.9, delay: 0.15 + i * 0.12, ease: [0.22, 1, 0.36, 1] }}
                />
              )}
            </g>
          );
        })}
        <circle cx={C} cy={C} r={R - 18} fill="#ffffff" />
        <circle cx={C} cy={C} r={R - 18} fill="none" stroke={color} strokeOpacity={0.25} />
      </svg>
      <motion.div
        className="absolute inset-0 flex flex-col items-center justify-center"
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: "spring", stiffness: 220, damping: 20, delay: 0.1 }}
      >
        <span className="serif-figure leading-none" style={{ color, fontSize: grade.length > 2 ? 64 : 76 }}>
          {grade}
        </span>
        <span className="num mt-2 text-sm text-slate">{score} of 100</span>
      </motion.div>
    </div>
  );
}
