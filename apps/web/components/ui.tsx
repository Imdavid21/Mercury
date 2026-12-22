"use client";

import { motion } from "motion/react";

export const spring = { type: "spring", stiffness: 260, damping: 28, mass: 1 } as const;
export const snappy = { type: "spring", stiffness: 420, damping: 34, mass: 0.8 } as const;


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
    <div className="inline-flex rounded-lg bg-fill p-[3px]" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`relative rounded-md px-3.5 py-[6px] text-[14px] font-medium transition-colors ${value === o.value ? "text-fg" : "text-fg-2 hover:text-fg"}`}
        >
          {value === o.value && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-md bg-surface shadow-[0_1px_2px_rgb(11_19_36/0.08),0_0_0_1px_rgb(11_19_36/0.05)]" transition={snappy} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Ten segments, filled to the score. The filled state is in the HTML, so it is right before any script runs;
 * the fill-in is a CSS animation layered on top.
 */
export function Meter({ score, color }: { score: number | null; color: string }) {
  const on = score === null ? 0 : Math.round(score / 10);
  return (
    <div className="grid grid-cols-10 gap-[3px]" aria-hidden>
      {Array.from({ length: 10 }, (_, k) => (
        <i
          key={k}
          className={`h-[5px] rounded-xs ${k < on ? "meter-on" : "bg-fill-2"}`}
          style={k < on ? { background: color, animationDelay: `${80 + k * 35}ms` } : undefined}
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
