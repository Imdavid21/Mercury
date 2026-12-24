"use client";

import { useCallback, useState } from "react";
import { deskError } from "@/lib/errors";
import { fromUnits7 as num, money } from "@/lib/format";
import { deskId, fundSymbols, txUrl, usdcId } from "@/lib/testnet";
import { useRefresh } from "@/lib/use-refresh";
import { StatusView, type Move, type Status } from "./progress";
import { Action } from "./ui";
import { StartButtons } from "./wallet/sign-in";
import { useWallet } from "./wallet/wallet";

const UNIT = 10_000_000n;
const toUnits = (s: string) => {
  const [w, f = ""] = s.trim().split(".");
  if (!/^\d*$/.test(w) || !/^\d*$/.test(f) || (!w && !f)) return null;
  return BigInt(w || "0") * UNIT + BigInt((f + "0000000").slice(0, 7));
};

/** Lend USDC to the borrowing desk: it earns the fixed borrow rate on whatever is lent out. */
export function DeskLend() {
  const w = useWallet();
  const desk = deskId();
  const usdc = usdcId();
  const [amount, setAmount] = useState("");
  const [bal, setBal] = useState<{ usdc: number; lent: number; shares: bigint } | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [move, setMove] = useState<Move | null>(null);

  const refresh = useCallback(async () => {
    if (!w.session || !desk || !usdc) return;
    const me = w.session.address;
    try {
      const [u, sh] = await Promise.all([w.read<bigint>(usdc, "balance", { id: me }), w.read<bigint>(desk, "shares_of", { who: me })]);
      const lent = sh > 0n ? await w.read<bigint>(desk, "preview_redeem", { shares: sh }) : 0n;
      setBal({ usdc: num(u), lent: num(lent), shares: sh });
    } catch {
      setBal({ usdc: 0, lent: 0, shares: 0n });
    }
  }, [w, desk, usdc]);
  useRefresh(refresh);

  if (!desk || !usdc) return null;
  const me = w.session?.address ?? "";
  const units = toUnits(amount);
  const n = units ? num(units) : 0;
  const busy = status.kind === "working" || status.kind === "funding";
  const act = async (label: string, m: Move | null, fn: () => Promise<string>) => {
    setMove(m);
    setStatus({ kind: "working", stage: "check" });
    try {
      const hash = await fn();
      setStatus({ kind: "done", label, hash });
      setAmount("");
      await refresh();
    } catch (e) {
      setStatus({ kind: "error", message: deskError(e) });
    }
  };
  const stage = (s: "check" | "sign" | "send" | "done") => setStatus({ kind: "working", stage: s });

  return (
    <div className="card p-6 sm:p-7">
      <h2 className="text-[22px] font-bold tracking-[-0.03em]">Lend to borrowers</h2>
      {!w.session ? (
        <StartButtons />
      ) : (
        <>
          <dl className="mt-6 grid grid-cols-2 gap-4">
            <div>
              <dt className="text-[14px] text-fg-2">In your account</dt>
              <dd className="figure mt-2 text-[24px] leading-none">{bal ? money(bal.usdc) : "…"}</dd>
            </div>
            <div>
              <dt className="text-[14px] text-fg-2">Lent</dt>
              <dd className="figure mt-2 text-[24px] leading-none">{bal ? money(bal.lent) : "…"}</dd>
            </div>
          </dl>
          {bal && bal.usdc <= 0 && bal.shares === 0n ? (
            <button type="button" disabled={busy} onClick={() => act("Test funds added", null, () => w.fund((landed) => setStatus({ kind: "funding", landed })))} className="btn btn-primary mt-6 w-full">
              Get test funds
            </button>
          ) : (
            <>
              <label className="well mt-6 flex items-center px-5">
                <span className="sr-only">Amount in USDC</span>
                <input
                  inputMode="decimal"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                  className="num h-16 w-full min-w-0 bg-transparent text-[28px] font-bold tracking-[-0.03em] outline-none placeholder:text-fg-3"
                />
                <button type="button" className="chip hover:text-fg" onClick={() => setAmount(String(bal?.usdc ?? 0))}>
                  Max
                </button>
              </label>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <Action primary disabled={busy || n <= 0 || n > (bal?.usdc ?? 0)} onClick={() => act(`Lent ${money(n)} USDC`, { token: "USDC", out: true, place: "tank", name: "Borrowers" }, () => w.call(desk, "lend", { from: me, amount: units! }, stage))}>
                  Lend
                </Action>
                <Action disabled={busy || !bal || bal.shares === 0n} onClick={() => act("Withdrew everything", { token: "USDC", out: false, place: "tank", name: "Borrowers" }, () => w.call(desk, "redeem", { from: me, shares: bal!.shares }, stage))}>
                  Withdraw all
                </Action>
              </div>
            </>
          )}
          <StatusView status={status} move={move} symbols={fundSymbols()} href={txUrl} />
        </>
      )}
    </div>
  );
}
