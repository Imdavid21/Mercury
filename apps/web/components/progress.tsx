"use client";

import { motion } from "motion/react";
import { Avatar } from "./avatar";
import { ExtLink } from "./ext-link";
import { ProtocolLogo } from "./protocol-logo";
import { TokenIcon } from "./token-icon";
import { spring } from "./ui";
import { useWallet } from "./wallet/wallet";

/** Where a transaction really is. The wallet reports each stage as it happens; nothing here runs on a timer. */
export type Stage = "check" | "sign" | "send" | "done";
const SAY: Record<Stage, string> = { check: "Checking", sign: "Waiting for your approval", send: "On its way", done: "Done" };

/** What an action moves, and between whom. Each one is drawn from this, so a deposit never looks like a loan. */
export interface Move {
  token: string;
  /** From the person to the place, or back. */
  out: boolean;
  /** A tank fills and empties, a lock closes and opens, a protocol shows its logo. */
  place: "tank" | "lock" | "logo";
  name: string;
  logo?: string | null;
  /** A second token going the other way in the same transaction, such as the collateral behind a loan. */
  swap?: string;
}

const Check = () => (
  <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="m6 12.5 4 4 8-9" />
  </svg>
);

/** One transaction as it happens: the token waits at its owner, travels when the network has it, and lands. */
export function MovePath({ move, stage }: { move: Move; stage: Stage }) {
  const { session, roll } = useWallet();
  const done = stage === "done";
  const track = (token: string, out: boolean, y: string) => {
    const at = stage === "send" ? undefined : done === out ? "calc(100% - 28px)" : "0px";
    return (
      <span className={`absolute inset-x-0 ${y} h-7`}>
        <motion.span
          className="absolute top-0 block"
          initial={false}
          animate={stage === "send" ? { left: out ? ["0px", "calc(100% - 28px)"] : ["calc(100% - 28px)", "0px"], scale: [0.9, 1.1, 0.9] } : { left: at, scale: done ? 1 : 0.9 }}
          transition={stage === "send" ? { duration: 1.3, repeat: Infinity, ease: [0.6, 0, 0.3, 1] } : spring}
        >
          <TokenIcon symbol={token} size={28} />
        </motion.span>
      </span>
    );
  };
  return (
    <div className="flex items-start" role="img" aria-label={`${SAY[stage]}. ${move.token} ${move.out ? "to" : "from"} ${move.name}`}>
      <span className="w-[72px] flex-none text-center">
        <span className="relative mx-auto grid size-14 place-items-center">
          {stage === "sign" && <span className="ring-pulse absolute inset-0 rounded-full border-2 border-white" />}
          {session ? <Avatar address={session.address} roll={roll} size={56} /> : <Person />}
          {stage === "sign" && (
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={spring} className="absolute -bottom-1 -right-1 grid size-7 place-items-center rounded-full bg-white text-black ring-4 ring-surface">
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <circle cx="8" cy="12" r="3.5" />
                <path d="M11.5 12H20M17 12v3.5M20 12v2.5" />
              </svg>
            </motion.span>
          )}
        </span>
        <span className="mt-2 block text-[13px] leading-tight text-fg-2">You</span>
      </span>
      <span className={`relative mx-1 flex-1 ${move.swap ? "h-16" : "h-14"}`} aria-hidden>
        <span className={`absolute inset-x-0 border-t-2 border-dashed transition-colors duration-500 ${done ? "border-brand" : "border-fill-2"} ${move.swap ? "top-[14px]" : "top-[27px]"}`} />
        {move.swap && <span className={`absolute inset-x-0 top-[48px] border-t-2 border-dashed transition-colors duration-500 ${done ? "border-brand" : "border-fill-2"}`} />}
        {track(move.token, move.out, move.swap ? "top-0" : "top-[14px]")}
        {move.swap && track(move.swap, !move.out, "top-[34px]")}
      </span>
      <span className="w-[72px] flex-none text-center">
        <span className="relative mx-auto block size-14">
          {stage === "check" && <span className="ring-pulse absolute inset-0 rounded-full border-2 border-white" />}
          {move.place === "tank" && <Tank full={done ? move.out : !move.out} />}
          {move.place === "lock" && <Lock shut={done ? move.out : !move.out} />}
          {move.place === "logo" && (
            <span className="grid size-14 place-items-center rounded-full bg-fill">
              <ProtocolLogo src={move.logo ?? null} name="" size={30} />
            </span>
          )}
          {done && (
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={spring} className="absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-brand text-black ring-2 ring-black">
              <Check />
            </motion.span>
          )}
        </span>
        <span className="mt-2 block text-[13px] leading-tight text-fg-2">{move.name}</span>
      </span>
    </div>
  );
}

function Person() {
  return (
    <span className="grid size-14 place-items-center rounded-full bg-fill">
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
        <circle cx="12" cy="8.5" r="3.5" />
        <path d="M5 20c1.2-3.6 3.8-5.5 7-5.5s5.8 1.9 7 5.5" />
      </svg>
    </span>
  );
}

function Tank({ full }: { full: boolean }) {
  return (
    <span className="relative block size-14 overflow-hidden rounded-full bg-fill ring-1 ring-line-2">
      <motion.span className="absolute inset-x-0 bottom-0 bg-brand" initial={false} animate={{ height: full ? "68%" : "28%" }} transition={{ type: "spring", stiffness: 60, damping: 13 }}>
        <svg viewBox="0 0 400 20" preserveAspectRatio="none" className="pool-wave absolute bottom-full left-0 h-1.5 w-[200%] text-brand" aria-hidden>
          <path d="M0 20 V10 Q 25 0 50 10 T 100 10 T 150 10 T 200 10 T 250 10 T 300 10 T 350 10 T 400 10 V20 Z" fill="currentColor" />
        </svg>
      </motion.span>
    </span>
  );
}

function Lock({ shut }: { shut: boolean }) {
  return (
    <span className={`grid size-14 place-items-center rounded-full transition-colors duration-500 ${shut ? "bg-brand text-black" : "bg-fill text-fg"}`}>
      <svg viewBox="0 0 24 24" className="size-7 overflow-visible" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <motion.path d="M8 11V8a4 4 0 0 1 8 0v3" initial={false} animate={{ y: shut ? 0 : -3, rotate: shut ? 0 : -18 }} style={{ transformOrigin: "8px 11px" }} transition={spring} />
        <rect x="5" y="11" width="14" height="9" rx="2.5" fill="currentColor" stroke="none" />
      </svg>
    </span>
  );
}

/** Test funds arriving: each token drops in as its claim lands. `landed` is null when they come all at once. */
export function FundPath({ symbols, landed }: { symbols: string[]; landed: number | null }) {
  return (
    <div className="flex items-center justify-center gap-4" role="img" aria-label={landed === null ? "Adding test funds" : `Added ${landed} of ${symbols.length} test tokens`}>
      {symbols.map((s, i) => {
        const in_ = landed !== null && i < landed;
        const now = landed === null || i === landed;
        return (
          <motion.span key={s} initial={false} animate={{ y: in_ ? 0 : -5, opacity: in_ ? 1 : now ? 0.9 : 0.3, scale: in_ ? 1.06 : 0.92 }} transition={spring} className="relative grid size-12 place-items-center">
            {now && <span className="ring-pulse absolute inset-0 rounded-full border-2 border-brand" style={landed === null ? { animationDelay: `${i * 0.18}s` } : undefined} />}
            <TokenIcon symbol={s} size={38} />
            {in_ && (
              <span className="absolute -bottom-0.5 -right-0.5 grid size-[18px] place-items-center rounded-full bg-brand text-black ring-2 ring-black">
                <Check />
              </span>
            )}
          </motion.span>
        );
      })}
    </div>
  );
}

export type Status =
  | { kind: "idle" }
  | { kind: "working"; stage: Stage }
  | { kind: "funding"; landed: number | null }
  | { kind: "done"; label: string; hash: string }
  | { kind: "error"; message: string };

/** The one place a panel shows what is happening and how it ended. */
export function StatusView({ status, move, symbols = [], href }: { status: Status; move: Move | null; symbols?: string[]; href: (hash: string) => string }) {
  if (status.kind === "idle") return null;
  return (
    <motion.div key={status.kind === "working" || status.kind === "done" ? "tx" : status.kind} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring} role="status" className="mt-6">
      {status.kind === "working" && (move ? <MovePath move={move} stage={status.stage} /> : <FundPath symbols={symbols} landed={null} />)}
      {status.kind === "funding" && <FundPath symbols={symbols} landed={status.landed} />}
      {status.kind === "done" && (
        <>
          {move ? <MovePath move={move} stage="done" /> : <FundPath symbols={symbols} landed={symbols.length} />}
          <p className="mt-4 flex items-center justify-between gap-3 text-[15px]">
            <span className="font-semibold">{status.label}</span>
            {status.hash && (
              <ExtLink className="flex-none text-[14px] text-fg-2 underline decoration-line-2 hover:text-fg" href={href(status.hash)}>
                Receipt
              </ExtLink>
            )}
          </p>
        </>
      )}
      {status.kind === "error" && <p className="rounded-lg bg-bad-tint px-4 py-3 text-[15px] text-bad">{status.message}</p>}
    </motion.div>
  );
}
