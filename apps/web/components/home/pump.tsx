"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { ExtLink } from "@/components/ext-link";
import { GradeLetter } from "@/components/grade";
import { Info } from "@/components/info";
import { TokenIcon } from "@/components/token-icon";
import { spring } from "@/components/ui";
import type { Grade } from "@/lib/rater/types";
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
          . At other settings the loss is scaled from that one. The two grades replay the pool as it stood the day before, without and with Mercury&apos;s thin-market rule.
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
            <div className="p-6 sm:p-10">
              <p className="text-fg-2">What a Mercury Core vault would have lent it</p>
              <p className="figure mt-4 text-[44px] leading-none text-brand sm:text-[60px]">$0.00</p>
              <div className="mt-6 flex items-center gap-4">
                <span className="opacity-50">
                  <GradeLetter grade={before} size={34} />
                </span>
                <svg viewBox="0 0 40 12" className="w-10 text-fg-3" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M1 6h36M32 1l5 5-5 5" />
                </svg>
                <GradeLetter grade={after} size={34} />
                <Link href="/docs/methodology" className="ml-auto text-[14px] text-fg-2 underline decoration-line-2 hover:text-fg">
                  Replay it
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
