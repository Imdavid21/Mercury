"use client";

import Link from "next/link";
import { useState } from "react";
import {
  motion,
  useAnimationFrame,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type MotionValue,
} from "motion/react";
import { GRADES, type Grade } from "@/lib/rater/types";
import { gradeHex } from "./grade";

export interface OrbitBody {
  id: string;
  name: string;
  protocol: string;
  grade: Grade;
  gradeIndex: number;
  supplied: number;
  apy: number;
}

const SIZE = 560;
const C = SIZE / 2;
const R0 = 62;
const STEP = 25;

/** AAA sits closest to the centre; D sits on the outer ring. */
const ringRadius = (gradeIndex: number) => R0 + (7 - gradeIndex) * STEP;

function phaseOf(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return (h % 3600) / 3600;
}

const fmtUsd = (n: number) =>
  n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}K` : `$${n.toFixed(0)}`;

/**
 * Every rated market as a body in orbit. The better the grade, the closer it circles the centre.
 * Size follows USDC supplied. Outer orbits move slower, as they would around a star.
 */
export function Orbit({ bodies }: { bodies: OrbitBody[] }) {
  const reduce = useReducedMotion();
  const t = useMotionValue(0);
  const [active, setActive] = useState<string | null>(null);

  useAnimationFrame((time) => {
    if (!reduce) t.set(time / 1000);
  });

  const maxSupplied = Math.max(1, ...bodies.map((b) => b.supplied));
  const activeBody = bodies.find((b) => b.id === active) ?? null;

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[560px]">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-full w-full" role="img" aria-label="Rated markets in orbit by grade">
        <defs>
          <radialGradient id="core-glow" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#2973ff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#2973ff" stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle cx={C} cy={C} r={R0 + 30} fill="url(#core-glow)" />

        {GRADES.map((g, gi) => {
          const r = ringRadius(gi);
          const occupied = bodies.some((b) => b.gradeIndex === gi);
          return (
            <g key={g}>
              <motion.circle
                cx={C}
                cy={C}
                r={r}
                fill="none"
                stroke={occupied ? "rgb(255 255 255 / 0.22)" : "rgb(255 255 255 / 0.09)"}
                strokeWidth={1}
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 1.1, delay: 0.1 + (7 - gi) * 0.06, ease: [0.22, 1, 0.36, 1] }}
                style={{ rotate: -90, transformOrigin: "center" }}
              />
              <motion.text
                x={C}
                y={C - r - 5}
                textAnchor="middle"
                className="figure"
                fontSize={11}
                fill={occupied ? "rgb(255 255 255 / 0.72)" : "rgb(255 255 255 / 0.3)"}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.6 + (7 - gi) * 0.05 }}
              >
                {g}
              </motion.text>
            </g>
          );
        })}

        <motion.g
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 180, damping: 18, delay: 0.15 }}
          style={{ transformOrigin: "center" }}
        >
          <rect x={C - 26} y={C - 26} width={52} height={52} rx={14} fill="#2973ff" />
          <path
            d="M5 18V6l7 7 7-7v12"
            transform={`translate(${C - 16} ${C - 16}) scale(${32 / 24})`}
            fill="none"
            stroke="#ffffff"
            strokeWidth={2.4}
            strokeLinecap="square"
          />
        </motion.g>

        {bodies.map((b, i) => (
          <Body
            key={b.id}
            body={b}
            t={t}
            index={i}
            radiusPx={4 + 10 * Math.sqrt(b.supplied / maxSupplied)}
            active={active === b.id}
            onActive={setActive}
          />
        ))}
      </svg>

      <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center">
        <div
          className={`min-w-[220px] rounded-2xl bg-surface/85 px-4 py-3 text-left shadow-float backdrop-blur-xl transition-opacity duration-200 ${
            activeBody ? "opacity-100" : "opacity-0"
          }`}
          aria-live="polite"
        >
          {activeBody && (
            <>
              <div className="flex items-baseline justify-between gap-6">
                <span className="text-sm font-medium text-fg">{activeBody.name}</span>
                <span className="figure text-lg" style={{ color: gradeHex(activeBody.grade) }}>
                  {activeBody.grade}
                </span>
              </div>
              <div className="num mt-0.5 text-xs text-fg-2">
                {activeBody.protocol}, {fmtUsd(activeBody.supplied)} supplied, {(activeBody.apy * 100).toFixed(2)}% APY
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Body({
  body,
  t,
  index,
  radiusPx,
  active,
  onActive,
}: {
  body: OrbitBody;
  t: MotionValue<number>;
  index: number;
  radiusPx: number;
  active: boolean;
  onActive: (id: string | null) => void;
}) {
  const r = ringRadius(body.gradeIndex);
  const phase = phaseOf(body.id) * Math.PI * 2;
  // Angular speed falls with distance, roughly as an orbit would.
  const omega = 0.16 * Math.pow(R0 / r, 1.5);
  const x = useTransform(t, (s) => C + r * Math.cos(phase + s * omega));
  const y = useTransform(t, (s) => C + r * Math.sin(phase + s * omega));
  const color = gradeHex(body.grade);

  return (
    <Link
      href={`/markets/${body.id}`}
      aria-label={`${body.name}, grade ${body.grade}`}
      onMouseEnter={() => onActive(body.id)}
      onMouseLeave={() => onActive(null)}
      onFocus={() => onActive(body.id)}
      onBlur={() => onActive(null)}
    >
      <motion.circle
        cx={x}
        cy={y}
        fill={color}
        initial={{ r: 0, opacity: 0 }}
        animate={{ r: active ? radiusPx + 4 : radiusPx, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 20, delay: active ? 0 : 0.9 + index * 0.08 }}
        style={{ cursor: "pointer" }}
      />
      <motion.circle
        cx={x}
        cy={y}
        r={radiusPx + 9}
        fill="none"
        stroke={color}
        strokeOpacity={0.35}
        initial={{ opacity: 0 }}
        animate={{ opacity: active ? 1 : 0 }}
        transition={{ duration: 0.2 }}
      />
    </Link>
  );
}
