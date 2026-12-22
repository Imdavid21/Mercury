"use client";

import { fromUnits7 as num, money } from "@/lib/format";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useState, useSyncExternalStore } from "react";
import { deskNext, type DeskStep } from "@/lib/flow";
import { getTestFunds } from "@/lib/test-funds";
import { deskAssets, deskId, txUrl, usdcId } from "@/lib/testnet";
import { TokenIcon } from "./token-icon";
import { spring } from "./ui";
import { useWallet } from "./wallet/wallet";
import { ExtLink } from "@/components/ext-link";
import { useRefresh } from "@/lib/use-refresh";

const UNIT = 10_000_000n;
const toUnits = (s: string) => {
  const [w, f = ""] = s.trim().split(".");
  if (!/^\d*$/.test(w) || !/^\d*$/.test(f) || (!w && !f)) return null;
  return BigInt(w || "0") * UNIT + BigInt((f + "0000000").slice(0, 7));
};

interface Pos {
  debt: bigint;
  limit: bigint;
  liquidation_line: bigint;
  collateral: { asset: string; amount: bigint; value: bigint; ltv_bps: number }[];
}
type Status = { kind: "idle" } | { kind: "working" } | { kind: "done"; label: string; hash: string } | { kind: "error"; message: string };

const noSubscribe = () => () => undefined;

export function DeskPanel({ grades, rateBps }: { grades: Record<string, { grade: string; ltv: number }>; rateBps: number | null }) {
  const w = useWallet();
  const assets = deskAssets();
  const symbols = Object.keys(assets);
  const desk = deskId();
  const usdc = usdcId();
  // The page is cached for everyone, so the asset picked by a link (/borrow?asset=USDY) is read in the browser.
  const wanted = useSyncExternalStore(noSubscribe, () => new URLSearchParams(window.location.search).get("asset"), () => null);
  const fromLink = wanted ? symbols.find((s) => s.toLowerCase() === wanted.toLowerCase()) : undefined;
  const [picked, setSym] = useState<string | null>(null);
  const sym = picked ?? fromLink ?? symbols[0] ?? "USDY";
  const [amount, setAmount] = useState("");
  const [pos, setPos] = useState<Pos | null>(null);
  const [bal, setBal] = useState<{ usdc: number; asset: number }>({ usdc: 0, asset: 0 });
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const token = assets[sym];

  const refresh = useCallback(async () => {
    if (!w.session || !desk || !token) return;
    const me = w.session.address;
    try {
      const [p, u, a] = await Promise.all([
        w.read<Pos>(desk, "position", { who: me }),
        w.read<bigint>(usdc, "balance", { id: me }),
        w.read<bigint>(token, "balance", { id: me }),
      ]);
      setPos(p);
      setBal({ usdc: num(u), asset: num(a) });
    } catch {
      setPos(null);
    }
  }, [w, desk, token, usdc]);

  useRefresh(refresh);

  const suggested = deskNext({ signedIn: !!w.session, asset: bal.asset, usdc: bal.usdc, posted: num(pos?.collateral.find((c) => c.asset === token)?.amount), debt: num(pos?.debt), limit: num(pos?.limit) });
  // Prefill the amount each time the suggested next step changes; the person can still type over it.
  const prefill = `${suggested.step}:${suggested.amount}`;
  const [prefilled, setPrefilled] = useState("");
  if (prefilled !== prefill) {
    setPrefilled(prefill);
    setAmount(suggested.amount > 0 ? String(suggested.amount) : "");
  }

  const act = async (label: string, fn: () => Promise<string>) => {
    setStatus({ kind: "working" });
    try {
      const hash = await fn();
      setStatus({ kind: "done", label, hash });
      setAmount("");
      await refresh();
    } catch (e) {
      const m = (e as Error)?.message ?? String(e);
      setStatus({ kind: "error", message: /#3\b|OverLimit/.test(m) ? "That would take the loan over its limit for this grade." : m.length > 180 ? `${m.slice(0, 180)}…` : m });
    }
  };

  if (!desk || !token) {
    return <div className="card p-6 text-fg-2">The desk is being deployed to testnet. This panel opens when it is live.</div>;
  }

  const units = toUnits(amount);
  const me = w.session?.address ?? "";
  const debt = num(pos?.debt);
  const limit = num(pos?.limit);
  const line = num(pos?.liquidation_line);
  const posted = num(pos?.collateral.find((c) => c.asset === token)?.amount);
  const scale = Math.max(line, debt, limit, 1) * 1.1;
  const busy = status.kind === "working";
  const next = deskNext({ signedIn: !!w.session, asset: bal.asset, usdc: bal.usdc, posted, debt, limit });
  const LABEL: Record<DeskStep, string> = {
    signin: "Sign in",
    claim: "Get test funds",
    post: `Post t${sym} as collateral`,
    borrow: "Borrow USDC",
    repay: "Repay",
    withdraw: `Take back t${sym}`,
    done: "Nothing left to do",
  };
  const rate = rateBps === null ? null : `${(rateBps / 100).toFixed(2)}%`;
  const HINT: Record<DeskStep, string> = {
    signin: "",
    claim: "Start with 1,000 test USDC and 1,000 of each collateral token. No signature needed.",
    post: "Post your tokens as collateral to open a borrow limit.",
    borrow: `t${sym}'s grade lets you borrow up to ${money(limit)} USDC${rate ? `, at ${rate} a year` : ""}.`,
    repay: "Pay the loan back to free your collateral.",
    withdraw: "Your loan is clear. Take the collateral back.",
    done: "Claim test USDC to repay the loan.",
  };
  const run = () => {
    const a = units ?? 0n;
    switch (next.step) {
      case "claim":
        return act("Test funds added", () => getTestFunds(me));
      case "post":
        return act(`Posted ${amount} t${sym}`, () => w.call(desk, "post", { from: me, asset: token, amount: a }));
      case "borrow":
        return act(`Borrowed ${amount} USDC`, () => w.call(desk, "borrow", { from: me, amount: a }));
      case "repay":
        return act(`Repaid ${amount} USDC`, () => w.call(desk, "repay", { from: me, on_behalf: me, amount: a }));
      case "withdraw":
        return act(`Took back ${amount} t${sym}`, () => w.call(desk, "unpost", { from: me, asset: token, amount: a }));
      default:
        return;
    }
  };
  const takesAmount = ["post", "borrow", "repay", "withdraw"].includes(next.step);

  return (
    <div className="card p-6 sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-bold tracking-[-0.03em]">Borrow USDC</h2>
          <div className="mt-1 text-[14px] text-fg-2">On testnet, with test tokens</div>
        </div>
        {rate && (
          <div className="text-right">
            <div className="figure text-[28px] leading-none text-brand">{rate}</div>
            <div className="mt-1.5 text-[14px] text-fg-2">Fixed rate a year</div>
          </div>
        )}
      </div>

      <div className="mt-6">
        {!w.session ? (
          <button type="button" onClick={w.openDialog} className="btn btn-primary w-full">
            Sign in to borrow
          </button>
        ) : (
          <>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Collateral">
              {symbols.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={sym === s}
                  onClick={() => setSym(s)}
                  className={`flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-4 text-[15px] font-semibold transition-colors ${sym === s ? "bg-white text-black" : "bg-fill text-fg-2 hover:bg-fill-2"}`}
                >
                  <TokenIcon symbol={s} size={26} />t{s}
                  <span className={`text-[14px] font-normal ${sym === s ? "text-black/60" : "text-fg-3"}`}>{grades[s] ? `${grades[s].grade}, ${Math.round(grades[s].ltv * 100)}%` : ""}</span>
                </button>
              ))}
            </div>

            <div className="mt-6">
              <div className="flex justify-between text-[14px] text-fg-2">
                <span>Borrowed {money(debt)} of {money(limit)} USDC</span>
                <span>Liquidation above {money(line)}</span>
              </div>
              <div className="relative mt-2.5 h-3 overflow-hidden rounded-full bg-fill" aria-hidden>
                <motion.div className="absolute inset-y-0 left-0 rounded-full bg-fill-2" animate={{ width: `${(limit / scale) * 100}%` }} transition={spring} />
                <motion.div className={`absolute inset-y-0 left-0 rounded-full ${debt > line ? "bg-bad" : debt > limit ? "bg-weak" : "bg-brand"}`} animate={{ width: `${(debt / scale) * 100}%` }} transition={spring} />
                <motion.div className="absolute inset-y-0 w-[2px] bg-white" animate={{ left: `${(line / scale) * 100}%` }} transition={spring} />
              </div>
              <p className="mt-2.5 text-[14px] text-fg-2">
                {posted > 0 ? `${money(posted)} t${sym} posted. ` : ""}In your account: {money(bal.asset)} t{sym}, {money(bal.usdc)} USDC.
              </p>
              {debt > 0 && line > 0 && (
                <p className={`mt-2 text-[14px] ${debt >= line ? "text-bad" : "text-fg-2"}`}>
                  {debt >= line
                    ? "This loan can be liquidated now. Repay part of it or post more collateral."
                    : `Safe unless your collateral loses ${Math.max(0, (1 - debt / line) * 100).toFixed(0)}% of its value, or its grade is cut.`}
                </p>
              )}
            </div>

            <p className="mt-6 text-fg-2">{HINT[next.step]}</p>
            {takesAmount && <Amount value={amount} onChange={setAmount} />}
            {next.step !== "done" && (
              <div className="mt-4">
                <button type="button" disabled={busy || (takesAmount && !units)} onClick={run} className="btn btn-primary w-full">
                  {LABEL[next.step]}
                </button>
              </div>
            )}
          </>
        )}

        <AnimatePresence mode="wait">
          {status.kind !== "idle" && (
            <motion.div
              key={status.kind}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={spring}
              role="status"
              className={`mt-5 rounded-lg px-4 py-3 text-[15px] ${status.kind === "error" ? "bg-bad-tint text-bad" : status.kind === "done" ? "bg-good-tint text-good" : "bg-fill text-fg-2"}`}
            >
              {status.kind === "working" && (next.step === "claim" ? "Sending test funds. About 20 seconds." : "Confirm in your wallet, then wait a few seconds.")}
              {status.kind === "done" && (
                <>
                  {status.label}.{" "}
                  <ExtLink className="underline" href={txUrl(status.hash)}>
                    View transaction
                  </ExtLink>
                </>
              )}
              {status.kind === "error" && status.message}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Amount({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="well mt-4 flex items-center px-5">
      <span className="sr-only">Amount</span>
      <input
        inputMode="decimal"
        placeholder="Amount"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""))}
        className="num h-16 w-full bg-transparent text-[28px] font-bold tracking-[-0.03em] text-fg outline-none placeholder:text-fg-3"
      />
    </label>
  );
}
