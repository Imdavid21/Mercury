"use client";

import { motion } from "motion/react";
import { ExtLink } from "./ext-link";
import { TokenIcon } from "./token-icon";
import { spring } from "./ui";

/** Where a transaction really is. The wallet reports each stage as it happens; nothing here runs on a timer. */
export type Stage = "check" | "sign" | "send" | "done";
const ORDER: Stage[] = ["check", "sign", "send", "done"];
const SAY: Record<Stage, string> = { check: "Checking", sign: "Waiting for your approval", send: "Sending to the network", done: "Done" };

const GLYPH: Record<Stage, React.ReactNode> = {
  check: <><circle cx="11" cy="11" r="5.5" /><path d="m15.2 15.2 4.3 4.3" /></>,
  sign: <><circle cx="8" cy="12" r="3.5" /><path d="M11.5 12H20M17 12v3.5M20 12v2.5" /></>,
  send: <path d="M5 12h13M12.5 6.5 18 12l-5.5 5.5" />,
  done: <path d="m6 12.5 4 4 8-9" />,
};

/** The path of one transaction: check, approve, send, land. */
export function TxPath({ stage }: { stage: Stage }) {
  const at = ORDER.indexOf(stage);
  return (
    <div className="flex items-center" role="img" aria-label={SAY[stage]}>
      {ORDER.map((s, i) => {
        const past = i < at || stage === "done";
        const now = i === at && stage !== "done";
        return (
          <div key={s} className={`flex items-center ${i ? "flex-1" : ""}`}>
            {i > 0 && (
              <span className="relative mx-1.5 h-[3px] flex-1 overflow-hidden rounded-full bg-fill">
                <motion.span className="absolute inset-0 origin-left rounded-full bg-brand" initial={false} animate={{ scaleX: past || now ? 1 : 0 }} transition={spring} />
                {now && <span className="flow absolute inset-y-0 w-1/3 rounded-full bg-white" />}
              </span>
            )}
            <span className="relative grid size-11 place-items-center">
              {now && <span className="ring-pulse absolute inset-0 rounded-full border-2 border-brand" />}
              <motion.span
                initial={false}
                animate={{ scale: now ? 1 : 0.86 }}
                transition={spring}
                className={`grid size-11 place-items-center rounded-full transition-colors duration-300 ${past ? "bg-brand text-black" : now ? "bg-white text-black" : "bg-fill text-fg-3"}`}
              >
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  {GLYPH[s]}
                </svg>
              </motion.span>
            </span>
          </div>
        );
      })}
    </div>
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
                <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  {GLYPH.done}
                </svg>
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
export function StatusView({ status, symbols = [], href }: { status: Status; symbols?: string[]; href: (hash: string) => string }) {
  if (status.kind === "idle") return null;
  return (
    <motion.div key={status.kind === "working" || status.kind === "done" ? "tx" : status.kind} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring} role="status" className="mt-6">
      {status.kind === "working" && <TxPath stage={status.stage} />}
      {status.kind === "funding" && <FundPath symbols={symbols} landed={status.landed} />}
      {status.kind === "done" && (
        <>
          <TxPath stage="done" />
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
