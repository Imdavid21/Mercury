"use client";

import { useCallback, useEffect, useState } from "react";
import { getTestFunds } from "@/lib/test-funds";
import { deskId, txUrl, usdcId } from "@/lib/testnet";
import { Action } from "./ui";
import { useWallet } from "./wallet/wallet";

const UNIT = 10_000_000n;
const toUnits = (s: string) => {
  const [w, f = ""] = s.trim().split(".");
  if (!/^\d*$/.test(w) || !/^\d*$/.test(f) || (!w && !f)) return null;
  return BigInt(w || "0") * UNIT + BigInt((f + "0000000").slice(0, 7));
};
const num = (v: bigint | undefined) => (v === undefined ? 0 : Number(v) / 1e7);
const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Lend USDC to the borrowing desk: it earns the fixed borrow rate on whatever is lent out. */
export function DeskLend({ rateBps, utilization }: { rateBps: number | null; utilization: number | null }) {
  const w = useWallet();
  const desk = deskId();
  const usdc = usdcId();
  const [amount, setAmount] = useState("");
  const [bal, setBal] = useState({ usdc: 0, lent: 0, shares: 0n });
  const [msg, setMsg] = useState<{ ok: boolean; text: string; hash?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (!w.session || !desk || !usdc) return;
    const me = w.session.address;
    const [u, sh] = await Promise.all([w.read<bigint>(usdc, "balance", { id: me }), w.read<bigint>(desk, "shares_of", { who: me })]).catch(() => [0n, 0n]);
    const lent = sh > 0n ? await w.read<bigint>(desk, "preview_redeem", { shares: sh }).catch(() => 0n) : 0n;
    setBal({ usdc: num(u), lent: num(lent), shares: sh });
  }, [w, desk, usdc]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!desk || !usdc) return null;
  const me = w.session?.address ?? "";
  const units = toUnits(amount);
  const apy = rateBps !== null && utilization !== null ? (rateBps / 10_000) * utilization : null;
  const act = async (label: string, fn: () => Promise<string>) => {
    setBusy(true);
    setMsg(null);
    try {
      const hash = await fn();
      setMsg({ ok: true, text: label, hash });
      setAmount("");
      await refresh();
    } catch (e) {
      const m = (e as Error)?.message ?? String(e);
      setMsg({ ok: false, text: m.length > 160 ? `${m.slice(0, 160)}…` : m });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-[22px] font-semibold tracking-[-0.02em]">Lend to the borrowing desk</h2>
        {apy !== null && (
          <span className="text-right">
            <span className="figure text-[20px]">{(apy * 100).toFixed(2)}%</span>
            <span className="ml-1.5 text-[13px] text-fg-3">APY now</span>
          </span>
        )}
      </div>
      <p className="mt-2 max-w-[36rem] text-[14px] text-fg-2">
        Earns the {rateBps !== null ? `${(rateBps / 100).toFixed(2)}%` : "fixed"} borrow rate on the share that is lent out. Only collateral
        graded BBB or better can borrow it.
      </p>
      {!w.session ? (
        <button type="button" onClick={w.openDialog} className="btn btn-secondary mt-4">
          Sign in to lend
        </button>
      ) : (
        <>
          <p className="mt-3 text-[13px] text-fg-3">
            Lent: {money(bal.lent)} USDC. In your account: {money(bal.usdc)} USDC.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <label className="flex flex-1 items-center rounded-[10px] bg-surface px-4 ring-1 ring-line-2 focus-within:ring-2 focus-within:ring-brand">
              <span className="sr-only">Amount in USDC</span>
              <input
                inputMode="decimal"
                placeholder="Amount"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                className="h-11 w-full bg-transparent text-[16px] tabular-nums outline-none placeholder:text-fg-3"
              />
              <button type="button" className="text-[13px] font-medium text-brand" onClick={() => setAmount(String(bal.usdc))}>
                Max
              </button>
            </label>
            {bal.usdc > 0 ? (
              <Action primary disabled={busy || !units || num(units ?? 0n) > bal.usdc} onClick={() => act("Lent to the borrowing desk", () => w.call(desk, "lend", { from: me, amount: units! }))}>
                Lend
              </Action>
            ) : (
              <Action primary disabled={busy} onClick={() => act("Test funds added", () => getTestFunds(me))}>
                Get test funds
              </Action>
            )}
            <Action disabled={busy || bal.shares === 0n} onClick={() => act("Withdrew your USDC", () => w.call(desk, "redeem", { from: me, shares: bal.shares }))}>
              Withdraw all
            </Action>
          </div>
        </>
      )}
      {msg && (
        <p role="status" className={`mt-3 text-[13px] ${msg.ok ? "text-good" : "text-bad"}`}>
          {msg.text}.{" "}
          {msg.hash && (
            <a className="underline" href={txUrl(msg.hash)}>
              View transaction
            </a>
          )}
        </p>
      )}
    </section>
  );
}
