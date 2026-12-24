"use client";

import { motion } from "motion/react";
import { useCallback, useState } from "react";
import { poolError } from "@/lib/errors";
import { fmtPct, money } from "@/lib/format";
import { COMFORT, EVERYTHING, POOL_ASSETS, lockFor, readPool, request, roomFor, type PoolAccount } from "@/lib/test-pool";
import { fundSymbols, poolId, txUrl } from "@/lib/testnet";
import { useRefresh } from "@/lib/use-refresh";
import { Info } from "./info";
import { StatusView, type Move, type Stage, type Status } from "./progress";
import { TokenIcon } from "./token-icon";
import { Action, Segmented, spring } from "./ui";
import { StartButtons } from "./wallet/sign-in";
import { useWallet } from "./wallet/wallet";

const units = (n: number) => BigInt(Math.round(n * 1e7));
const field = (n: number) => (n <= 0 ? "" : String(Math.floor(n * 1e7 + 1e-7) / 1e7));

/** Lend to the testnet pool, or borrow from it. One amount either way: the XLM a loan needs is worked out for you. */
export function PoolPanel({ supplyApy, borrowApy }: { supplyApy: number; borrowApy: number }) {
  const w = useWallet();
  const [tab, setTab] = useState<"lend" | "borrow">("lend");
  const [amount, setAmount] = useState("");
  const [a, setA] = useState<PoolAccount | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [move, setMove] = useState<Move | null>(null);
  const [funding, setFunding] = useState<string[]>([]);

  const refresh = useCallback(async () => {
    if (!w.session) return;
    setA(await readPool(w.read, w.session.address).catch(() => null));
  }, [w]);
  useRefresh(refresh);

  const me = w.session?.address ?? "";
  const n = Number(amount) || 0;
  const busy = status.kind === "working" || status.kind === "funding" || !a;
  const stage = (s: Stage) => setStatus({ kind: "working", stage: s });
  const run = async (label: string, m: Move | null, fn: () => Promise<string>) => {
    setMove(m);
    setStatus({ kind: "working", stage: "check" });
    try {
      const hash = await fn();
      setStatus({ kind: "done", label, hash });
      setAmount("");
    } catch (e) {
      setStatus({ kind: "error", message: poolError(e) });
    }
    await refresh();
  };
  const submit = (label: string, m: Omit<Move, "place" | "name">, requests: ReturnType<typeof request>[]) => run(label, { ...m, place: "tank", name: "The pool" }, () => w.call(poolId(), "submit", { from: me, spender: me, to: me, requests }, stage));
  const { USDC, XLM } = POOL_ASSETS;

  const debt = a?.debt ?? 0;
  const room = a ? roomFor(a) : 0;
  const lock = a && n > 0 ? lockFor(a, debt + n) : 0;
  const limit = a ? a.locked * a.power : 0;
  const borrow = () => {
    // A hair more than the sum, so rounding never leaves the lock short.
    const extra = lock > 0 ? units(Math.min(a!.xlm, lock * 1.0001)) : 0n;
    return submit(`Borrowed ${money(n)} USDC`, { token: "USDC", out: false, swap: extra > 0n ? "XLM" : undefined }, [...(extra > 0n ? [request("lock", XLM, extra)] : []), request("borrow", USDC, units(n))]);
  };
  // Offers slightly more than is owed, for the interest that builds up on the way. The pool returns the rest.
  const close = () => submit("Repaid, XLM unlocked", { token: "USDC", out: true, swap: "XLM" }, [request("repay", USDC, units(Math.min(a!.cash, debt * 1.0001 + 0.0001))), request("unlock", XLM, EVERYTHING)]);

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <Segmented
          id="pool"
          value={tab}
          onChange={(t) => {
            setTab(t);
            setAmount("");
            setStatus({ kind: "idle" });
          }}
          options={[
            { value: "lend", label: "Lend" },
            { value: "borrow", label: "Borrow" },
          ]}
        />
        <span className="text-right">
          <span className={`figure block text-[26px] leading-none ${tab === "lend" ? "text-brand" : ""}`}>{fmtPct(tab === "lend" ? supplyApy : borrowApy)}</span>
          <span className="mt-1.5 block text-[13px] text-fg-2">{tab === "lend" ? "you earn a year" : "you pay a year"}</span>
        </span>
      </div>

      {!w.session ? (
        <StartButtons />
      ) : (
        <>
          <label className="well mt-6 flex items-center gap-3 px-5">
            <span className="sr-only">Amount in USDC</span>
            <input
              inputMode="decimal"
              placeholder="0.00"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value.replace(/[^\d.]/g, ""));
                if (status.kind !== "working") setStatus({ kind: "idle" });
              }}
              className="num h-16 w-full min-w-0 bg-transparent text-[28px] font-bold tracking-[-0.03em] outline-none placeholder:text-fg-3"
            />
            <span className="shrink-0 text-[15px] text-fg-2">USDC</span>
            <button type="button" className="chip shrink-0 hover:text-fg" onClick={() => setAmount(field(tab === "lend" ? (a?.cash ?? 0) : room * 0.999))}>
              Max
            </button>
          </label>

          {tab === "lend" ? (
            <>
              <p className="num mt-3 text-[14px] text-fg-2">{a ? `You have ${money(a.cash)}. Lent here ${money(a.lent)}.` : "Reading your balances…"}</p>
              {a && a.cash < 1e-6 && a.lent < 1e-6 ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setFunding(fundSymbols());
                    void run("Test funds added", null, () => w.fund((landed) => setStatus({ kind: "funding", landed })));
                  }}
                  className="btn btn-primary mt-4 w-full"
                >
                  Get test funds
                </button>
              ) : (
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <Action primary disabled={busy || n <= 0 || n > (a?.cash ?? 0) + 1e-7} onClick={() => void submit(`Lent ${money(n)} USDC`, { token: "USDC", out: true }, [request("lend", USDC, units(n))])}>
                    Lend
                  </Action>
                  <Action disabled={busy || !a || a.lent < 1e-6} onClick={() => void submit(n > 0 ? `Withdrew ${money(Math.min(n, a!.lent))} USDC` : "Withdrew everything", { token: "USDC", out: false }, [request("withdraw", USDC, n > 0 ? units(n) : EVERYTHING)])}>
                    {n > 0 ? "Withdraw" : "Withdraw all"}
                  </Action>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="mt-4 flex items-center gap-3 rounded-lg bg-fill px-4 py-3">
                <TokenIcon symbol="XLM" size={28} />
                <span className="text-[14px] text-fg-2">Locked as collateral</span>
                <span className="num ml-auto font-semibold">
                  {money((a?.locked ?? 0) + (Number.isFinite(lock) ? lock : 0))} XLM
                </span>
                <Info label="How much gets locked">
                  Mercury locks just enough test XLM for the loan to use {Math.round(COMFORT * 100)}% of its limit. If XLM falls and the loan passes the limit, anyone can liquidate it. Repaying unlocks the XLM.
                </Info>
              </div>
              {debt > 1e-6 && (
                <div className="mt-4">
                  <div className="flex justify-between text-[14px] text-fg-2">
                    <span>
                      You owe <b className="num font-semibold text-fg">{money(debt)}</b>
                    </span>
                    <span className="num">Limit {money(limit)}</span>
                  </div>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-fill" aria-hidden>
                    <motion.div className={`h-full rounded-full ${debt > limit * 0.9 ? "bg-bad" : debt > limit * 0.75 ? "bg-weak" : "bg-brand"}`} initial={false} animate={{ width: `${Math.min(100, limit ? (debt / limit) * 100 : 0)}%` }} transition={spring} />
                  </div>
                </div>
              )}
              {n > room + 1e-7 && a && a.xlm + a.locked > 0 && <p className="mt-3 text-[14px] text-weak">Your XLM covers up to {money(room)} USDC.</p>}
              {a && a.xlm + a.locked < 1e-6 ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setFunding(["XLM"]);
                    setStatus({ kind: "funding", landed: 0 });
                    void run("Test XLM added", null, async () => {
                      setStatus({ kind: "funding", landed: 0 });
                      return w.claim(XLM);
                    });
                  }}
                  className="btn btn-primary mt-4 w-full"
                >
                  Get test XLM to borrow against
                </button>
              ) : (
                <button type="button" disabled={busy || n <= 0 || n > room + 1e-7} onClick={() => void borrow()} className="btn btn-primary mt-4 w-full">
                  Borrow USDC
                </button>
              )}
              {debt > 1e-6 && (
                <button type="button" disabled={busy || a!.cash < debt} onClick={() => void close()} className="btn btn-secondary mt-3 w-full">
                  Repay {money(debt)} and unlock XLM
                </button>
              )}
              {debt > 1e-6 && a!.cash < debt && <p className="mt-3 text-[14px] text-weak">You have {money(a!.cash)} USDC, less than you owe.</p>}
            </>
          )}
          <StatusView status={status} move={move} symbols={funding} href={txUrl} />
        </>
      )}
    </div>
  );
}
