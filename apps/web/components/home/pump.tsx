"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { ExtLink } from "@/components/ext-link";
import { GradeLetter } from "@/components/grade";
import { Info } from "@/components/info";
import { TokenIcon } from "@/components/token-icon";
import { spring } from "@/components/ui";
import { GRADES, type Grade } from "@/lib/rater/types";
import { Dial } from "./dial";

/** What the attacker took from YieldBlox on 22 Feb 2026, with USTRY pushed to about a hundred times its value. */
const LOST = 10.97;
const PUSHED = 100;

export function PumpDemo({ before, after }: { before: Grade; after: Grade }) {
  const [x, setX] = useState(PUSHED);
  const share = (x - 1) / (PUSHED - 1);
  const lost = LOST * share;
  // The price line: flat, then a spike as tall as the push.
  const top = 210 - 190 * share;
  const line = `M0 210 L 300 208 L 420 210 L 520 206 C 560 206 566 ${top} 600 ${top} L 640 ${top + 6 * share} L 680 ${top}`;
  return (
    <section className="mx-auto max-w-[1240px] px-5 sm:px-8" aria-label="The YieldBlox attack">
      <div className="flex items-center gap-4">
        <h2 className="display text-[44px] sm:text-[72px]">Fake a price.</h2>
        <Info label="What happened" href="/docs/methodology#oracle-sources">
          On 22 Feb 2026 an attacker pushed USTRY to about 100 times its value on a market where almost none of it traded, and borrowed $10.97M from the
          YieldBlox pool against it.{" "}
          <ExtLink href="https://rekt.news/yieldblox-rekt" className="underline decoration-line-2 hover:text-fg">
            Source
          </ExtLink>
          . At other settings the loss is scaled from that one. The grade replays the pool as it stood the day before. Price check is Mercury&apos;s thin-market rule, on or off. The vault is the Core vault, which lends at BBB or better. Mercury did not exist then.
        </Info>
      </div>

      <div className="card mt-10 overflow-hidden">
        <div className="grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:divide-x lg:divide-line">
          <div className="relative p-6 sm:p-10">
            <div className="flex items-center gap-3">
              <TokenIcon symbol="USTRY" size={36} />
              <span className="font-semibold">USTRY price</span>
              <span className="figure ml-auto text-[32px] text-bad sm:text-[44px]">{x}x</span>
            </div>
            <svg viewBox="0 0 680 220" className="mt-6 w-full overflow-visible" aria-hidden>
              <motion.path fill="var(--color-bad-tint)" initial={false} animate={{ d: `${line} L 680 220 L 0 220 Z` }} transition={spring} />
              <motion.path fill="none" stroke="var(--color-bad)" strokeWidth={3} strokeLinejoin="round" initial={false} animate={{ d: line }} transition={spring} />
            </svg>
            <div className="mt-2">
              <Dial label="How far the price is pushed" value={x} onChange={setX} min={1} max={PUSHED} step={1} say={`${x} times its value`} tone="var(--color-bad)" />
            </div>
          </div>
          <div className="grid divide-y divide-line max-lg:border-t max-lg:border-line">
            <div className="relative overflow-hidden p-6 sm:p-10">
              <motion.span className="absolute inset-y-0 left-0 bg-bad-tint" initial={false} animate={{ width: `${share * 100}%` }} transition={spring} aria-hidden />
              <div className="relative">
                <p className="text-fg-2">Drained from the pool</p>
                <p className="figure mt-4 text-[44px] leading-none text-bad sm:text-[60px]">${lost.toFixed(2)}M</p>
              </div>
            </div>
            <Verdict before={before} after={after} />
          </div>
        </div>
      </div>
    </section>
  );
}

/** Grade a Core vault needs before it lends. */
const FLOOR = GRADES.indexOf("BBB");

/** Where the pool sat on the grade scale the day before, and what the check on its price source does to it. */
function Verdict({ before, after }: { before: Grade; after: Grade }) {
  const [on, setOn] = useState(true);
  const grade = on ? after : before;
  const at = GRADES.indexOf(grade);
  const passes = at >= FLOOR;
  const x = (i: number) => `${((i + 0.5) / GRADES.length) * 100}%`;
  return (
    <div className="p-6 sm:p-10">
      <div className="flex items-center justify-between gap-4">
        <p className="text-fg-2">Mercury&apos;s grade, replayed</p>
        <button type="button" role="switch" aria-checked={on} onClick={() => setOn((v) => !v)} className="flex flex-none items-center gap-2.5 text-[14px] font-semibold">
          Price check
          <span className={`flex h-7 w-12 items-center rounded-full p-1 transition-colors ${on ? "justify-end bg-brand" : "justify-start bg-fill-2"}`}>
            <motion.span layout transition={spring} className="size-5 rounded-full bg-black" />
          </span>
        </button>
      </div>
      <div className="mt-4 flex items-end justify-between gap-4" aria-live="polite">
        <motion.span key={grade} initial={{ y: on ? -28 : 28, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={spring} className="block">
          <GradeLetter grade={grade} size={104} />
        </motion.span>
        <motion.span
          key={passes ? "in" : "out"}
          initial={{ scale: 1.5, rotate: -10, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={spring}
          className={`mb-3 rounded-full px-5 py-2 text-[16px] font-bold ${passes ? "bg-bad text-black" : "bg-brand text-black"}`}
        >
          {passes ? "Vault lends" : "Vault refuses"}
        </motion.span>
      </div>
      <div className="relative mt-8" aria-hidden>
        <div className="flex gap-1">
          {GRADES.map((g, i) => (
            <span key={g} className={`h-2.5 flex-1 rounded-full ${i >= FLOOR ? "bg-fill-2" : "bg-weak/25"}`} />
          ))}
        </div>
        <motion.span className="absolute top-[5px] size-6 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_6px_#0c0c0c]" initial={false} animate={{ left: x(at) }} transition={spring} />
        <span className="absolute -top-2 h-[26px] w-[2px] -translate-x-1/2 bg-white" style={{ left: `${(FLOOR / GRADES.length) * 100}%` }} />
        <div className="mt-3 flex gap-1 text-center text-[12px] text-fg-3">
          {GRADES.map((g) => (
            <span key={g} className={`flex-1 ${g === grade ? "font-bold text-fg" : ""}`}>
              {g}
            </span>
          ))}
        </div>
        <span className="mt-1.5 block text-[12px] text-fg-2" style={{ marginLeft: `calc(${(FLOOR / GRADES.length) * 100}% - 1px)` }}>
          Vault floor
        </span>
      </div>
    </div>
  );
}
