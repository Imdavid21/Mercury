"use client";

import { AnimatePresence, motion, useMotionValue, useTransform, type PanInfo } from "motion/react";
import { useState } from "react";
import { GradeLetter } from "@/components/grade";
import { Info } from "@/components/info";
import { PairIcon } from "@/components/token-icon";
import { spring } from "@/components/ui";
import type { Grade } from "@/lib/rater/types";

export interface GuessCard {
  id: string;
  name: string;
  protocol: string;
  symbols: string[];
  apy: string;
  size: string;
  grade: Grade;
  passes: boolean;
  facts: { good: boolean; text: string }[];
}

const SWIPE = 110;

/** Real markets, shown first the way most sites show them. Say yes or no, then see what Mercury knows. */
export function Guess({ cards }: { cards: GuessCard[] }) {
  const [at, setAt] = useState(0);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const card = cards[at];
  const answered = answers.length > at;
  const agreed = answers.filter((a, i) => a === cards[i].passes).length;
  const finished = at >= cards.length;
  if (cards.length < 3) return null;

  const answer = (yes: boolean) => !answered && !finished && setAnswers((a) => [...a, yes]);
  const again = () => {
    setAt(0);
    setAnswers([]);
  };

  return (
    <section className="mx-auto max-w-[1240px] px-5 sm:px-8" aria-label="Would you lend here?">
      <div className="grid items-center gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1fr)_440px]">
        <div className="lg:self-end">
          <h2 className="display text-[52px] sm:text-[84px] lg:text-[104px]">Would you lend here?</h2>
          <div className="mt-7 flex items-center gap-3">
            <span className="flex gap-2" role="img" aria-label={`${answers.length} of ${cards.length} answered`}>
              {cards.map((c, i) => (
                <span key={c.id} className={`h-2 rounded-full transition-all duration-300 ${i === at ? `w-10 ${answered ? (answers[i] === c.passes ? "bg-brand" : "bg-bad") : "bg-white"}` : i < answers.length ? `w-5 ${answers[i] === c.passes ? "bg-brand" : "bg-bad"}` : "w-5 bg-fill-2"}`} />
              ))}
            </span>
            <Info label="About these markets" href="/docs/methodology">
              Real markets on Stellar, read from the chain. Some are closed to new money right now. A mint mark means you and Mercury agreed. A rating is an opinion, not advice.
            </Info>
          </div>
        </div>

        <div className="relative mx-auto h-[430px] w-full max-w-[440px] [perspective:1400px] lg:row-span-2">
          {/* The rest of the deck, so it is clear there is more to come. */}
          {[2, 1].map((d) => at + d < cards.length && <span key={d} className="card absolute inset-0" style={{ transform: `translateY(${d * 14}px) scale(${1 - d * 0.05})`, opacity: 1 - d * 0.3 }} aria-hidden />)}
          <AnimatePresence mode="popLayout" initial={false}>
            {finished ? (
              <motion.div key="end" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={spring} className="card absolute inset-0 flex flex-col items-center justify-center bg-surface p-8 text-center">
                <p className="text-[96px] font-extrabold leading-none tracking-[-0.06em]">
                  {agreed}
                  <span className="text-fg-3">/{cards.length}</span>
                </p>
                <p className="mt-5 text-[20px] font-semibold leading-snug">
                  {agreed === cards.length ? "You and Mercury agree on all of them." : `You and Mercury agree on ${agreed}. Look twice at the other ${cards.length - agreed}.`}
                </p>
              </motion.div>
            ) : (
              <Face key={card.id} card={card} answer={answered ? answers[at] : null} onAnswer={answer} />
            )}
          </AnimatePresence>
        </div>

        <div className="mx-auto flex w-full max-w-[440px] gap-3 lg:mx-0 lg:self-start">
          {finished ? (
            <>
              <a href="#markets" className="btn btn-primary flex-1">
                See all markets
              </a>
              <button type="button" onClick={again} className="btn btn-secondary flex-1">
                Play again
              </button>
            </>
          ) : answered ? (
            <button type="button" onClick={() => setAt((i) => i + 1)} className="btn btn-primary flex-1">
              {at === cards.length - 1 ? "See how you did" : "Next one"}
            </button>
          ) : (
            <>
              <button type="button" onClick={() => answer(false)} className="btn btn-secondary flex-1">
                No
              </button>
              <button type="button" onClick={() => answer(true)} className="btn btn-primary flex-1">
                Yes
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function Face({ card, answer, onAnswer, ref }: { card: GuessCard; answer: boolean | null; onAnswer: (yes: boolean) => void; ref?: React.Ref<HTMLDivElement> }) {
  const x = useMotionValue(0);
  const tilt = useTransform(x, [-220, 220], [-12, 12]);
  const yes = useTransform(x, [30, SWIPE], [0, 1]);
  const no = useTransform(x, [-SWIPE, -30], [1, 0]);
  const open = answer !== null;
  const end = (_: unknown, i: PanInfo) => {
    if (Math.abs(i.offset.x) > SWIPE) onAnswer(i.offset.x > 0);
  };
  return (
    <motion.div
      ref={ref}
      className={`absolute inset-0 touch-pan-y select-none ${open ? "" : "cursor-grab active:cursor-grabbing"}`}
      style={{ x, rotate: tilt }}
      drag={open ? false : "x"}
      dragSnapToOrigin
      dragElastic={0.8}
      dragConstraints={{ left: 0, right: 0 }}
      onDragEnd={end}
      initial={{ scale: 0.95, y: 14 }}
      animate={{ scale: 1, y: 0 }}
      exit={{ x: answer ? 520 : -520, opacity: 0, transition: { duration: 0.32 } }}
      transition={spring}
    >
      <motion.div className="relative h-full [transform-style:preserve-3d]" initial={false} animate={{ rotateY: open ? 180 : 0 }} transition={{ type: "spring", stiffness: 130, damping: 18 }}>
        <div className="card absolute inset-0 flex flex-col bg-surface p-7 [backface-visibility:hidden]" aria-hidden={open}>
          <Top card={card} />
          <div className="mt-auto">
            <p className="text-fg-2">Pays you</p>
            <p className="mt-1 text-[72px] font-extrabold leading-none tracking-[-0.06em] text-brand">{card.apy}</p>
            <p className="mt-1 text-fg-2">a year</p>
          </div>
          <p className="mt-7 border-t border-line pt-5 text-[17px]">
            <b className="font-bold">{card.size}</b> <span className="text-fg-2">already lent here</span>
          </p>
          <motion.span style={{ opacity: yes }} className="absolute left-6 top-24 -rotate-12 rounded-lg border-4 border-brand px-4 py-1 text-[34px] font-extrabold text-brand" aria-hidden>
            YES
          </motion.span>
          <motion.span style={{ opacity: no }} className="absolute right-6 top-24 rotate-12 rounded-lg border-4 border-bad px-4 py-1 text-[34px] font-extrabold text-bad" aria-hidden>
            NO
          </motion.span>
        </div>
        <div className="card absolute inset-0 flex flex-col bg-surface p-7 [backface-visibility:hidden] [transform:rotateY(180deg)]" aria-hidden={!open}>
          <Top card={card} />
          <div className="mt-6 flex items-center justify-between gap-4">
            <GradeLetter grade={card.grade} size={92} />
            <span className={`max-w-[118px] rounded-lg px-4 py-2 text-center text-[15px] font-bold leading-tight ${card.passes ? "bg-brand text-black" : "bg-bad text-black"}`}>{card.passes ? "Our vaults say yes" : "Our vaults say no"}</span>
          </div>
          <ul className="mt-auto space-y-3" role={open ? "status" : undefined}>
            {card.facts.map((f) => (
              <li key={f.text} className="flex gap-3 text-[16px] leading-snug">
                <svg viewBox="0 0 20 20" className={`mt-[1px] size-5 flex-none ${f.good ? "text-brand" : "text-bad"}`} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  {f.good ? <path d="m4 10.5 4 4 8-9" /> : <path d="M5 5l10 10M15 5 5 15" />}
                </svg>
                {f.text}
              </li>
            ))}
          </ul>
        </div>
      </motion.div>
    </motion.div>
  );
}

function Top({ card }: { card: GuessCard }) {
  return (
    <div className="flex items-center gap-3">
      <PairIcon symbols={card.symbols} size={32} />
      <span className="min-w-0">
        <span className="block truncate text-[19px] font-bold tracking-[-0.02em]">{card.name}</span>
        <span className="block truncate text-[14px] text-fg-2">{card.protocol}</span>
      </span>
    </div>
  );
}
