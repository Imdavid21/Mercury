"use client";

import { motion, useMotionValueEvent, useSpring } from "motion/react";
import { useEffect, useState } from "react";

export const spring = { type: "spring", stiffness: 260, damping: 28, mass: 1 } as const;
export const soft = { type: "spring", stiffness: 140, damping: 22, mass: 1 } as const;
export const snappy = { type: "spring", stiffness: 420, damping: 34, mass: 0.8 } as const;

export const rise = {
  hidden: { opacity: 0, y: 14 },
  show: (i = 0) => ({ opacity: 1, y: 0, transition: { ...spring, delay: i * 0.045 } }),
};

/** A pill switch whose highlight slides to the chosen option. */
export function Segmented<T extends string>({
  id,
  value,
  onChange,
  options,
}: {
  id: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="inline-flex rounded-[10px] bg-fill p-[3px]" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`relative rounded-[8px] px-3.5 py-[6px] text-[14px] font-medium transition-colors ${value === o.value ? "text-fg" : "text-fg-2 hover:text-fg"}`}
        >
          {value === o.value && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-[8px] bg-surface shadow-[inset_0_1px_0_rgb(255_255_255/0.08),0_0_0_1px_rgb(255_255_255/0.08)]" transition={snappy} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** A number that settles into place with spring physics. */
export function Ticker({ value, format }: { value: number; format: (v: number) => string }) {
  const mv = useSpring(0, { stiffness: 120, damping: 20, mass: 1 });
  const [text, setText] = useState(format(0));
  useEffect(() => mv.set(value), [mv, value]);
  useMotionValueEvent(mv, "change", (v) => setText(format(v)));
  return <span className="tabular-nums">{text}</span>;
}

const TRACK = "rgba(255, 255, 255, 0.08)";

/** Ten segments, filled to the score. */
export function Meter({ score, color }: { score: number | null; color: string }) {
  const on = score === null ? 0 : Math.round(score / 10);
  return (
    <div className="grid grid-cols-10 gap-[3px]" aria-hidden>
      {Array.from({ length: 10 }, (_, k) => (
        <motion.i
          key={k}
          className="h-[5px] rounded-[2px]"
          initial={{ background: TRACK }}
          animate={{ background: k < on ? color : TRACK }}
          transition={{ ...soft, delay: 0.15 + k * 0.03 }}
        />
      ))}
    </div>
  );
}

/** A pill action button; the press-in feedback comes from the shared .btn styles. */
export function Action({
  children,
  primary,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  primary?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={`btn ${primary ? "btn-primary" : "btn-secondary"}`}>
      {children}
    </button>
  );
}
