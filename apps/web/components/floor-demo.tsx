"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { TIERS } from "@/lib/allocate";
import { GRADES, type Grade } from "@/lib/rater/types";
import { GradeMark } from "./grade";
import { Segmented, spring } from "./ui";

export interface FloorRow {
  id: string;
  name: string;
  grade: Grade;
  supplied: number;
}

const usd = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n)}`);

/** The product in one picture: pick a vault, and every real market splits into allowed or blocked by its floor. */
export function FloorDemo({ rows }: { rows: FloorRow[] }) {
  const [key, setKey] = useState<(typeof TIERS)[number]["key"]>("core");
  const tier = TIERS.find((t) => t.key === key)!;
  const floor = GRADES.indexOf(tier.floor);
  const list = rows
    .filter((r) => r.supplied >= 1000)
    .sort((a, b) => GRADES.indexOf(b.grade) - GRADES.indexOf(a.grade) || b.supplied - a.supplied)
    .slice(0, 6);
  const open = list.filter((r) => GRADES.indexOf(r.grade) >= floor).length;

  return (
    <div className="card relative overflow-hidden rounded-panel p-5 shadow-float sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <Segmented
          id="floor-demo"
          value={key}
          onChange={setKey}
          options={TIERS.map((t) => ({ value: t.key, label: t.name }))}
        />
        <span className="text-[13px] text-fg-3">
          Floor <b className="font-medium text-fg">{tier.floor}</b>
        </span>
      </div>
      <p className="mt-4 text-[15px] text-fg-2">
        {open === 0 ? "No live market clears this floor, so the vault holds cash." : `${open} of ${list.length} markets can receive funds.`}
      </p>
      <ul className="mt-3 flex flex-col gap-1.5">
        {list.map((r) => {
          const ok = GRADES.indexOf(r.grade) >= floor;
          return (
            <motion.li
              key={r.id}
              layout
              transition={spring}
              className="flex items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3"
              style={{ opacity: ok ? 1 : 0.5 }}
            >
              <span className="min-w-0 flex-1 truncate text-[14.5px] text-fg">{r.name}</span>
              <span className="num text-[13px] text-fg-3">{usd(r.supplied)}</span>
              <GradeMark grade={r.grade} className="w-[52px] text-[14px]" />
              <span className={`w-[64px] rounded-full px-2.5 py-1 text-center text-[12px] font-medium ${ok ? "bg-good/15 text-good" : "bg-bad/15 text-bad"}`}>
                {ok ? "Allowed" : "Blocked"}
              </span>
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}
