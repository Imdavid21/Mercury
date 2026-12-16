"use client";

import { motion } from "motion/react";
import { Ticker, rise } from "./ui";

type Format = "int" | "usd" | "pct" | "pct2";
const fmt: Record<Format, (v: number) => string> = {
  int: (v) => Math.round(v).toString(),
  usd: (v) => (v >= 999.5e6 ? `$${(v / 1e9).toFixed(2)}B` : v >= 999.5e3 ? `$${(v / 1e6).toFixed(1)}M` : v >= 9_999.5 ? `$${Math.round(v / 1e3)}K` : `$${Math.round(v).toLocaleString("en-US")}`),
  pct: (v) => (v > 0 && v < 0.005 ? "<1%" : v > 0.995 && v < 1 ? ">99%" : `${Math.round(v * 100)}%`),
  pct2: (v) => `${(v * 100).toFixed(2)}%`,
};

export function StatCards({ items }: { items: { label: string; value: number; format: Format; note: string }[] }) {
  return (
    <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
      {items.map((it, i) => (
        <motion.div
          key={it.label}
          variants={rise}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true }}
          custom={i}
          className="rounded-[14px] border border-rule bg-white px-5 py-[18px]"
        >
          <span className="text-[13px] text-slate">{it.label}</span>
          <b className="serif-figure mt-1 block text-[32px] font-medium leading-tight text-ink">
            <Ticker value={it.value} format={fmt[it.format]} />
          </b>
          <span className="text-[12.5px] text-slate">{it.note}</span>
        </motion.div>
      ))}
    </div>
  );
}
