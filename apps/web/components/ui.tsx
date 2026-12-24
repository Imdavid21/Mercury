"use client";

import { motion } from "motion/react";

export const spring = { type: "spring", stiffness: 260, damping: 28, mass: 1 } as const;
export const snappy = { type: "spring", stiffness: 420, damping: 34, mass: 0.8 } as const;


export function Spinner() {
  return <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />;
}

/** A pill switch whose white highlight slides to the chosen option. */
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
    <div className="inline-flex rounded-full bg-fill p-1" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`relative whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors sm:px-4 sm:text-[15px] ${value === o.value ? "text-black" : "text-fg-2 hover:text-fg"}`}
        >
          {value === o.value && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-full bg-white" transition={snappy} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** A score from 0 to 100 as one bar. Drawn on the server, so it is right before any script runs. */
export function Bar({ score, tone }: { score: number | null; tone: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-fill" aria-hidden>
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(0, Math.min(100, score ?? 0))}%` }} />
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
