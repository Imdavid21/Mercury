"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { deskNext, type DeskStep } from "@/lib/flow";
import { deskAssets, deskId, txUrl, usdcId } from "@/lib/testnet";
import { TokenIcon } from "./token-icon";
import { Action, Segmented, spring } from "./ui";
import { useWallet } from "./wallet/wallet";

const UNIT = 10_000_000n;
const toUnits = (s: string) => {
  const [w, f = ""] = s.trim().split(".");
  if (!/^\d*$/.test(w) || !/^\d*$/.test(f) || (!w && !f)) return null;
  return BigInt(w || "0") * UNIT + BigInt((f + "0000000").slice(0, 7));
};
const num = (v: bigint | number | undefined) => (v === undefined ? 0 : Number(v) / 1e7);
const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface Pos {
  debt: bigint;
  limit: bigint;
  liquidation_line: bigint;
  collateral: { asset: string; amount: bigint; value: bigint; ltv_bps: number }[];
}
type Status = { kind: "idle" } | { kind: "working" } | { kind: "done"; label: string; hash: string } | { kind: "error"; message: string };

export function DeskPanel({ grades, initial }: { grades: Record<string, { grade: string; ltv: number }>; initial?: string }) {
  const w = useWallet();
  const assets = deskAssets();
  const symbols = Object.keys(assets);
  const desk = deskId();
  const usdc = usdcId();
  const [mode, setMode] = useState<"borrow" | "lend">("borrow");
  const [sym, setSym] = useState(initial && symbols.includes(initial) ? initial : (symbols[0] ?? "USDY"));
  const [amount, setAmount] = useState("");
  const [pos, setPos] = useState<Pos | null>(null);
  const [bal, setBal] = useState<{ usdc: number; asset: number; shares: bigint; lent: number }>({ usdc: 0, asset: 0, shares: 0n, lent: 0 });
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const token = assets[sym];

  const refresh = useCallback(async () => {
    if (!w.session || !desk || !token) return;
    const me = w.session.address;
    try {
      const [p, u, a, sh] = await Promise.all([
        w.read<Pos>(desk, "position", { who: me }),
        w.read<bigint>(usdc, "balance", { id: me }),
        w.read<bigint>(token, "balance", { id: me }),
        w.read<bigint>(desk, "shares_of", { who: me }),
      ]);
      const lent = sh > 0n ? await w.read<bigint>(desk, "preview_redeem", { shares: sh }) : 0n;
      setPos(p);
      setBal({ usdc: num(u), asset: num(a), shares: sh, lent: num(lent) });
    } catch {
      setPos(null);
    }
  }, [w, desk, token, usdc]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const suggested = deskNext({ signedIn: !!w.session, asset: bal.asset, usdc: bal.usdc, posted: num(pos?.collateral.find((c) => c.asset === token)?.amount), debt: num(pos?.debt), limit: num(pos?.limit) });
  useEffect(() => {
    setAmount(suggested.amount > 0 ? String(suggested.amount) : "");
  }, [suggested.step, suggested.amount]);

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
    claim: `Get test t${sym}`,
    post: `Post t${sym} as collateral`,
    borrow: "Borrow USDC",
    repay: "Repay",
    withdraw: `Take back t${sym}`,
    done: "Nothing left to do",
  };
  const HINT: Record<DeskStep, string> = {
    signin: "Sign in with a passkey. Test tokens are free.",
    claim: "Claim free test tokens to use as collateral.",
    post: "Lock your tokens in the desk to open a borrow limit.",
    borrow: `Your grade allows up to ${money(limit)} USDC.`,
    repay: "Pay the loan back to free your collateral.",
    withdraw: "Your loan is clear. Take the collateral back.",
    done: "Claim test USDC to repay the loan.",
  };
  const run = () => {
    const a = units ?? 0n;
    switch (next.step) {
      case "claim":
        return act(`Claimed 1,000 t${sym}`, () => w.call(token, "faucet", { to: me }));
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
    <div className="overflow-hidden card">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <Segmented id="desk-mode" value={mode} onChange={setMode} options={[{ value: "borrow", label: "Borrow" }, { value: "lend", label: "Lend" }]} />
        <span className="text-[12.5px] text-fg-3">Testnet, test tokens</span>
      </div>

      <div className="p-5">
        {!w.session ? (
          <div>
            <p className="text-[15px] text-fg-2">Sign in with a passkey or a Stellar wallet. Test tokens come from a faucet, so nothing here uses real money.</p>
            <button type="button" onClick={w.openDialog} className="btn btn-primary mt-5">
              Sign in
            </button>
          </div>
        ) : mode === "borrow" ? (
          <>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Collateral">
              {symbols.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={sym === s}
                  onClick={() => setSym(s)}
                  className={`flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3.5 text-[14px] font-medium transition-colors ${sym === s ? "bg-brand-tint text-fg ring-1 ring-brand" : "bg-fill text-fg-2 hover:bg-fill-2"}`}
                >
                  <TokenIcon symbol={s} size={24} />t{s}
                  <span className="text-[12.5px] text-fg-3">{grades[s] ? `${grades[s].grade}, ${Math.round(grades[s].ltv * 100)}%` : ""}</span>
                </button>
              ))}
            </div>

            <div className="mt-5">
              <div className="flex justify-between text-[13px] text-fg-3">
                <span>Borrowed {money(debt)} of {money(limit)} USDC</span>
                <span>Liquidation above {money(line)}</span>
              </div>
              <div className="relative mt-2 h-2.5 overflow-hidden rounded-full bg-fill-2" aria-hidden>
                <motion.div className="absolute inset-y-0 left-0 rounded-full bg-brand/25" animate={{ width: `${(limit / scale) * 100}%` }} transition={spring} />
                <motion.div className={`absolute inset-y-0 left-0 rounded-full ${debt > line ? "bg-bad" : debt > limit ? "bg-weak" : "bg-brand"}`} animate={{ width: `${(debt / scale) * 100}%` }} transition={spring} />
                <motion.div className="absolute inset-y-0 w-[2px] bg-fg" animate={{ left: `${(line / scale) * 100}%` }} transition={spring} />
              </div>
              <p className="mt-2 text-[13px] text-fg-3">
                {posted > 0 ? `${money(posted)} t${sym} posted. ` : ""}In your account: {money(bal.asset)} t{sym}, {money(bal.usdc)} USDC.
              </p>
            </div>

            <p className="mt-5 text-[15px] text-fg-2">{HINT[next.step]}</p>
            {takesAmount && <Amount value={amount} onChange={setAmount} />}
            {next.step !== "done" && (
              <div className="mt-3">
                <Action primary disabled={busy || (takesAmount && !units)} onClick={run}>
                  {LABEL[next.step]}
                </Action>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="text-[15px] text-fg-2">
              Lend USDC to the desk. It earns the borrow rate on whatever is lent out, and only collateral graded BBB or better can borrow it.
            </p>
            <p className="mt-3 text-[13px] text-fg-3">
              Lent: {money(bal.lent)} USDC. In your account: {money(bal.usdc)} USDC.
            </p>
            <Amount value={amount} onChange={setAmount} />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Action primary disabled={busy || !units || num(units ?? 0n) > bal.usdc} onClick={() => act(`Lent ${amount} USDC`, () => w.call(desk, "lend", { from: me, amount: units! }))}>
                Lend
              </Action>
              <Action
                disabled={busy || bal.shares === 0n}
                onClick={() => act("Withdrew your USDC", () => w.call(desk, "redeem", { from: me, shares: bal.shares }))}
              >
                Withdraw all
              </Action>
            </div>
            <button type="button" disabled={busy} onClick={() => act("Claimed 1,000 test USDC", () => w.call(usdc, "faucet", { to: me }))} className="mt-3 text-[14px] text-brand hover:underline disabled:text-fg-3">
              Claim 1,000 test USDC
            </button>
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
              className={`mt-4 rounded-[10px] px-4 py-3 text-sm ${status.kind === "error" ? "bg-[#fbe9e6] text-bad" : status.kind === "done" ? "bg-[#e6f4ee] text-good" : "bg-fill text-fg-2"}`}
            >
              {status.kind === "working" && "Confirm on your device, then wait a few seconds for the ledger to close."}
              {status.kind === "done" && (
                <>
                  {status.label}.{" "}
                  <a className="underline" href={txUrl(status.hash)}>
                    View transaction
                  </a>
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

function Amount({ value, onChange }: { value: string; onChange: (v: string) => void; unit?: string }) {
  return (
    <label className="mt-3 flex items-center rounded-[10px] bg-surface px-4 ring-1 ring-line-2 transition-shadow focus-within:ring-2 focus-within:ring-brand">
      <span className="sr-only">Amount</span>
      <input
        inputMode="decimal"
        placeholder="Amount"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""))}
        className="h-12 w-full bg-transparent text-[18px] font-semibold tabular-nums text-fg outline-none placeholder:font-normal placeholder:text-fg-3"
      />
    </label>
  );
}
