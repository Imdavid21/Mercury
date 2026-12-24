"use client";

import { motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { ExtLink } from "@/components/ext-link";
import { GradeLetter } from "@/components/grade";
import { Info } from "@/components/info";
import { TokenIcon } from "@/components/token-icon";
import { spring } from "@/components/ui";
import type { Grade } from "@/lib/rater/types";

/** The YieldBlox attack of 22 Feb 2026, one step at a time. `grade` is computed from a replay of the pool. */
export function Heist({ grade }: { grade: Grade }) {
  const steps = [
    { say: "This pool lends money to anyone who locks up USTRY, a token almost nobody trades.", next: "Fake its price" },
    { say: "With so few buyers and sellers, a thief can push its price up 100 times.", next: "Borrow against it" },
    { say: "The pool trusts the fake price and lends out $10.97M. The thief never pays it back.", next: "See what Mercury does" },
    { say: `Mercury checks where each price comes from. It gives this pool a ${grade}, so our vaults stay away.`, next: "Start again" },
  ];
  const [step, setStep] = useState(0);
  const [touched, setTouched] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { amount: 0.6 });
  const still = useReducedMotion();

  // Plays through once on its own. The first click hands it over.
  useEffect(() => {
    if (!seen || touched || still || step === steps.length - 1) return;
    const t = setTimeout(() => setStep((s) => s + 1), 4200);
    return () => clearTimeout(t);
  }, [seen, touched, still, step, steps.length]);

  const go = (s: number) => {
    setTouched(true);
    setStep(s);
  };

  return (
    <section className="mx-auto max-w-[1240px] px-5 sm:px-8" aria-label="The YieldBlox attack">
      <div className="flex items-end gap-4">
        <h2 className="display text-[44px] sm:text-[72px]">
          Is your money safe?
          <br />
          Check here first.
        </h2>
        <span className="mb-2 sm:mb-4">
          <Info label="What happened" href="/docs/methodology#oracle-sources">
            YieldBlox, on Stellar, 22 Feb 2026.{" "}
            <ExtLink href="https://rekt.news/yieldblox-rekt" className="underline decoration-line-2 hover:text-fg">
              Source
            </ExtLink>
            . Mercury did not exist then. The rating comes from replaying the pool as it stood the day before. The drawings are not to scale.
          </Info>
        </span>
      </div>

      <div ref={ref} className="card mt-10 overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-3">
          <Scene title="USTRY price" on={step <= 1}>
            <Price up={step >= 1} />
          </Scene>
          <Scene title="The pool" on={step === 2} className="border-l border-line">
            <Pool drained={step >= 2} />
          </Scene>
          <Scene title="Mercury's rating" short on={step === 3} className="border-line max-lg:col-span-2 max-lg:border-t lg:border-l">
            <Verdict grade={grade} open={step === 3} />
          </Scene>
        </div>

        <div className="border-t border-line p-6 sm:p-10">
          <div className="flex gap-2" role="group" aria-label="Steps">
            {steps.map((s, i) => (
              <button key={s.next} type="button" onClick={() => go(i)} aria-label={`Step ${i + 1}`} aria-current={i === step ? "step" : undefined} className="group -my-3 flex-1 py-3">
                <span className="block h-1.5 overflow-hidden rounded-full bg-fill group-hover:bg-fill-2">
                  <motion.span className="block h-full origin-left rounded-full bg-white" initial={false} animate={{ scaleX: i <= step ? 1 : 0 }} transition={spring} />
                </span>
              </button>
            ))}
          </div>
          <div className="mt-8 flex flex-col gap-7 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
            {/* Every sentence takes up room at once, so the card keeps its height as they change. */}
            <div className="grid max-w-[44rem]" aria-live={touched ? "polite" : "off"}>
              {steps.map((s, i) => (
                <motion.p
                  key={s.next}
                  aria-hidden={i !== step}
                  initial={false}
                  animate={{ opacity: i === step ? 1 : 0, y: i === step ? 0 : 10 }}
                  transition={spring}
                  className={`col-start-1 row-start-1 text-[22px] font-semibold leading-snug tracking-[-0.02em] sm:text-[28px] ${i === step ? "" : "pointer-events-none"}`}
                >
                  {s.say}
                </motion.p>
              ))}
            </div>
            <button type="button" onClick={() => go((step + 1) % steps.length)} className={`btn flex-none max-lg:w-full lg:min-w-[220px] ${step === 3 ? "btn-secondary" : "btn-primary"}`}>
              {steps[step].next}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function Scene({ title, on, short = false, className = "", children }: { title: string; on: boolean; short?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div className={`flex min-w-0 flex-col p-5 transition-opacity duration-500 sm:p-10 ${on ? "" : "opacity-45"} ${className}`}>
      <h3 className="text-[15px] font-semibold sm:text-[17px]">{title}</h3>
      <div className={`mt-5 flex flex-col sm:h-[240px] ${short ? "h-[120px]" : "h-[170px]"}`}>{children}</div>
    </div>
  );
}

function Price({ up }: { up: boolean }) {
  const flat = "M0 176 L 60 174 L 120 177 L 180 175 C 196 175 200 175 212 175 L 256 176 L 300 174";
  const spike = "M0 176 L 60 174 L 120 177 L 180 175 C 196 175 200 12 212 12 L 256 18 L 300 12";
  return (
    <>
      <div className="flex items-center gap-3">
        <TokenIcon symbol="USTRY" size={32} />
        <motion.span key={String(up)} initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring} className={`text-[22px] font-bold tracking-[-0.03em] sm:text-[34px] ${up ? "text-bad" : ""}`}>
          {up ? "100x" : "Normal"}
        </motion.span>
      </div>
      <svg viewBox="0 0 300 180" preserveAspectRatio="none" className="mt-4 min-h-0 w-full flex-1 overflow-visible" aria-hidden>
        <motion.path fill="none" strokeWidth={3} strokeLinejoin="round" vectorEffect="non-scaling-stroke" initial={false} animate={{ d: up ? spike : flat, stroke: up ? "#ff8f8f" : "#ffffff" }} transition={{ ...spring, stiffness: 120 }} />
      </svg>
    </>
  );
}

function Pool({ drained }: { drained: boolean }) {
  return (
    <div className="relative flex-1 overflow-hidden rounded-xl bg-fill">
      <motion.div className="absolute inset-x-0 bottom-0 bg-white" initial={false} animate={{ height: drained ? "7%" : "82%" }} transition={{ type: "spring", stiffness: 40, damping: 16 }}>
        <svg viewBox="0 0 400 20" preserveAspectRatio="none" className="pool-wave absolute bottom-full left-0 h-3 w-[200%] text-white" aria-hidden>
          <path d="M0 20 V10 Q 25 0 50 10 T 100 10 T 150 10 T 200 10 T 250 10 T 300 10 T 350 10 T 400 10 V20 Z" fill="currentColor" />
        </svg>
      </motion.div>
      <div className="absolute inset-0 grid place-items-center text-center">
        {drained ? (
          <motion.span key="out" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...spring, delay: 0.35 }}>
            <span className="block text-[25px] font-bold tracking-[-0.04em] text-bad sm:text-[42px]">$10.97M</span>
            <span className="block text-[14px] text-fg-2 sm:text-[16px]">gone</span>
          </motion.span>
        ) : (
          <span className="mt-6 max-w-[100px] text-[16px] font-bold leading-tight text-black sm:max-w-none sm:text-[20px]">Lenders&apos; money</span>
        )}
      </div>
    </div>
  );
}

function Verdict({ grade, open }: { grade: Grade; open: boolean }) {
  return (
    <div className="flex flex-1 items-center justify-center gap-6 lg:flex-col lg:gap-5">
      {open ? (
        <>
          <motion.span initial={{ scale: 2, rotate: -14, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 300, damping: 18 }}>
            <GradeLetter grade={grade} size={120} />
          </motion.span>
          <motion.span initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.25 }} className="rounded-full bg-brand px-5 py-2 text-[16px] font-bold text-black">
            Vaults stay out
          </motion.span>
        </>
      ) : (
        <span className="grid size-[104px] place-items-center rounded-full border-2 border-dashed border-line-2 text-[44px] font-bold text-fg-3">?</span>
      )}
    </div>
  );
}
