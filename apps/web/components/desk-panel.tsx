"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { deskAssets, deskId, txUrl, usdcId } from "@/lib/testnet";
import { TokenIcon } from "./token-icon";
import { Segmented, spring } from "./ui";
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

export function DeskPanel({ grades }: { grades: Record<string, { grade: string; ltv: number }> }) {
  const w = useWallet();
  const assets = deskAssets();
  const symbols = Object.keys(assets);
  const desk = deskId();
  const usdc = usdcId();
  const [mode, setMode] = useState<"borrow" | "lend">("borrow");
  const [sym, setSym] = useState(symbols[0] ?? "USDY");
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
    return <div className="rounded-2xl border border-rule bg-white p-6 text-ink-2">The desk is being deployed to testnet. This panel opens when it is live.</div>;
  }

  const units = toUnits(amount);
  const me = w.session?.address ?? "";
  const debt = num(pos?.debt);
  const limit = num(pos?.limit);
  const line = num(pos?.liquidation_line);
  const posted = num(pos?.collateral.find((c) => c.asset === token)?.amount);
  const scale = Math.max(line, debt, limit, 1) * 1.1;
  const busy = status.kind === "working";

  return (
    <div className="overflow-hidden rounded-2xl border border-rule bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-rule px-5 py-3.5">
        <Segmented id="desk-mode" value={mode} onChange={setMode} options={[{ value: "borrow", label: "Borrow" }, { value: "lend", label: "Lend" }]} />
        <span className="text-[12.5px] text-slate">Testnet, test tokens</span>
      </div>

      <div className="p-5">
        {!w.session ? (
          <div>
            <p className="text-[15px] text-ink-2">Sign in with a passkey or a Stellar wallet. Test tokens come from a faucet, so nothing here uses real money.</p>
            <button type="button" onClick={w.openDialog} className="mt-5 rounded-full bg-indigo px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-indigo-deep">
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
                  className={`flex items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3.5 text-[14px] font-medium ${sym === s ? "border-indigo bg-lavender/60 text-ink" : "border-rule text-ink-2 hover:border-indigo/50"}`}
                >
                  <TokenIcon symbol={s} size={24} />t{s}
                  <span className="text-[12.5px] text-slate">{grades[s] ? `${grades[s].grade}, ${Math.round(grades[s].ltv * 100)}%` : ""}</span>
                </button>
              ))}
            </div>

            <div className="mt-5">
              <div className="flex justify-between text-[13px] text-slate">
                <span>Borrowed {money(debt)} of {money(limit)} USDC</span>
                <span>Liquidation above {money(line)}</span>
              </div>
              <div className="relative mt-2 h-3 overflow-hidden rounded-full bg-paper-2" aria-hidden>
                <motion.div className="absolute inset-y-0 left-0 rounded-full bg-lilac" animate={{ width: `${(limit / scale) * 100}%` }} transition={spring} />
                <motion.div className={`absolute inset-y-0 left-0 rounded-full ${debt > line ? "bg-bad" : debt > limit ? "bg-weak" : "bg-indigo"}`} animate={{ width: `${(debt / scale) * 100}%` }} transition={spring} />
                <motion.div className="absolute inset-y-0 w-[2px] bg-ink" animate={{ left: `${(line / scale) * 100}%` }} transition={spring} />
              </div>
              <p className="mt-2 text-[13px] text-slate">
                {posted > 0 ? `${money(posted)} t${sym} posted. ` : ""}In your account: {money(bal.asset)} t{sym}, {money(bal.usdc)} USDC.
              </p>
            </div>

            <Amount value={amount} onChange={setAmount} unit={amount && units ? "" : ""} />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Btn disabled={busy || !units || num(units ?? 0n) > bal.asset} onClick={() => act(`Posted ${amount} t${sym}`, () => w.call(desk, "post", { from: me, asset: token, amount: units! }))}>
                Post t{sym}
              </Btn>
              <Btn primary disabled={busy || !units || num(units ?? 0n) > limit - debt + 1e-7} onClick={() => act(`Borrowed ${amount} USDC`, () => w.call(desk, "borrow", { from: me, amount: units! }))}>
                Borrow USDC
              </Btn>
              <Btn disabled={busy || !units || debt === 0} onClick={() => act(`Repaid ${amount} USDC`, () => w.call(desk, "repay", { from: me, on_behalf: me, amount: units! }))}>
                Repay
              </Btn>
              <Btn disabled={busy || !units || num(units ?? 0n) > posted} onClick={() => act(`Withdrew ${amount} t${sym}`, () => w.call(desk, "unpost", { from: me, asset: token, amount: units! }))}>
                Withdraw t{sym}
              </Btn>
            </div>
            <button type="button" disabled={busy} onClick={() => act(`Claimed 1,000 t${sym}`, () => w.call(token, "faucet", { to: me }))} className="mt-3 text-[14px] text-indigo underline decoration-indigo/30 hover:decoration-indigo disabled:text-slate">
              Claim 1,000 test t{sym}
            </button>
          </>
        ) : (
          <>
            <p className="text-[15px] text-ink-2">
              Lend USDC to the desk. It earns the borrow rate on whatever is lent out, and only collateral graded BBB or better can borrow it.
            </p>
            <p className="mt-3 text-[13px] text-slate">
              Lent: {money(bal.lent)} USDC. In your account: {money(bal.usdc)} USDC.
            </p>
            <Amount value={amount} onChange={setAmount} />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Btn primary disabled={busy || !units || num(units ?? 0n) > bal.usdc} onClick={() => act(`Lent ${amount} USDC`, () => w.call(desk, "lend", { from: me, amount: units! }))}>
                Lend
              </Btn>
              <Btn
                disabled={busy || bal.shares === 0n}
                onClick={() => act("Withdrew your USDC", () => w.call(desk, "redeem", { from: me, shares: bal.shares }))}
              >
                Withdraw all
              </Btn>
            </div>
            <button type="button" disabled={busy} onClick={() => act("Claimed 1,000 test USDC", () => w.call(usdc, "faucet", { to: me }))} className="mt-3 text-[14px] text-indigo underline decoration-indigo/30 hover:decoration-indigo disabled:text-slate">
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
              className={`mt-4 rounded-xl px-4 py-3 text-sm ${status.kind === "error" ? "bg-bad/10 text-bad" : status.kind === "done" ? "bg-good/10 text-good" : "bg-paper-2 text-ink-2"}`}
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
    <label className="mt-5 flex items-center rounded-xl border border-rule bg-paper px-4 focus-within:border-indigo">
      <span className="sr-only">Amount</span>
      <input
        inputMode="decimal"
        placeholder="Amount"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""))}
        className="h-12 w-full bg-transparent text-[18px] font-semibold tabular-nums text-ink outline-none placeholder:font-normal placeholder:text-slate/60"
      />
    </label>
  );
}

function Btn({ children, primary, disabled, onClick }: { children: React.ReactNode; primary?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <motion.button
      type="button"
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={spring}
      disabled={disabled}
      onClick={onClick}
      className={`h-11 rounded-xl px-4 text-[14px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${primary ? "bg-indigo text-white hover:bg-indigo-deep" : "border border-rule bg-white text-ink hover:border-indigo"}`}
    >
      {children}
    </motion.button>
  );
}
