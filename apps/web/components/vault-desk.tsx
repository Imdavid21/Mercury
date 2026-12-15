"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { txUrl, VAULTS, usdcId, vaultId } from "@/lib/testnet";
import { useWallet } from "./wallet/wallet";

const UNIT = 10_000_000n;
const toUnits = (s: string) => {
  const [w, f = ""] = s.trim().split(".");
  if (!/^\d*$/.test(w) || !/^\d*$/.test(f)) return null;
  return BigInt(w || "0") * UNIT + BigInt((f + "0000000").slice(0, 7));
};
const fromUnits = (v: bigint | number | undefined) => (v === undefined ? 0 : Number(v) / 1e7);
const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface Position {
  usdc: number;
  shares: bigint;
  value: number;
  wait: number;
}

type Status = { kind: "idle" } | { kind: "working"; label: string } | { kind: "done"; label: string; hash: string } | { kind: "error"; message: string };

export function VaultDesk() {
  const w = useWallet();
  const [tab, setTab] = useState<(typeof VAULTS)[number]["key"]>("core");
  const [amount, setAmount] = useState("");
  const [pos, setPos] = useState<Position | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const vault = VAULTS.find((v) => v.key === tab)!;
  const vid = vaultId(vault.label);
  const usdc = usdcId();

  const refresh = useCallback(async () => {
    if (!w.session || !vid || !usdc) return setPos(null);
    const me = w.session.address;
    try {
      const [bal, shares, wait] = await Promise.all([
        w.read<bigint>(usdc, "balance", { id: me }),
        w.read<bigint>(vid, "balance", { id: me }),
        w.read<bigint | number>(usdc, "faucet_wait", { who: me }),
      ]);
      const value = shares > 0n ? await w.read<bigint>(vid, "preview_redeem", { shares }) : 0n;
      setPos({ usdc: fromUnits(bal), shares, value: fromUnits(value), wait: Number(wait) });
    } catch {
      setPos({ usdc: 0, shares: 0n, value: 0, wait: 0 });
    }
  }, [w, vid, usdc]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const act = async (label: string, fn: () => Promise<string>) => {
    setStatus({ kind: "working", label });
    try {
      const hash = await fn();
      setStatus({ kind: "done", label, hash });
      setAmount("");
      await refresh();
    } catch (e) {
      const msg = (e as Error)?.message ?? String(e);
      setStatus({ kind: "error", message: msg.length > 180 ? `${msg.slice(0, 180)}…` : msg });
    }
  };

  const units = toUnits(amount);
  const canDeposit = !!units && units > 0n && pos !== null && fromUnits(units) <= pos.usdc;
  const canWithdraw = !!units && units > 0n && pos !== null && fromUnits(units) <= pos.value + 1e-7;

  const deposit = () =>
    act(`Deposited ${money(fromUnits(units!))} USDC into ${vault.name}`, () =>
      w.call(vid, "deposit", { from: w.session!.address, amount: units! }),
    );

  const withdraw = () =>
    act(`Withdrew ${money(fromUnits(units!))} USDC from ${vault.name}`, async () => {
      // Convert the USDC amount to shares at the current price, capped at what the account holds.
      const value = pos!.value || 1;
      let shares = (pos!.shares * units!) / BigInt(Math.round(value * 1e7));
      if (shares > pos!.shares) shares = pos!.shares;
      return w.call(vid, "withdraw", { from: w.session!.address, shares });
    });

  const claim = () =>
    act("Claimed 1,000 test USDC", () => w.call(usdc, "faucet", { to: w.session!.address }));

  if (!vid) {
    return (
      <div className="rounded-2xl border border-rule bg-white p-6 text-ink-2">
        The testnet vaults are being redeployed. This panel opens when they are live again.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-rule bg-white">
      <div className="flex border-b border-rule" role="tablist" aria-label="Choose a vault">
        {VAULTS.map((v) => (
          <button
            key={v.key}
            role="tab"
            aria-selected={tab === v.key}
            onClick={() => setTab(v.key)}
            className="relative flex-1 px-4 py-3.5 text-left"
          >
            <span className={`block text-[15px] font-semibold ${tab === v.key ? "text-ink" : "text-slate"}`}>{v.name}</span>
            <span className="block text-xs text-slate">Floor {v.floor}</span>
            {tab === v.key && (
              <motion.span layoutId="desk-tab" className="absolute inset-x-0 bottom-0 h-[2px] bg-indigo" transition={{ type: "spring", stiffness: 500, damping: 40 }} />
            )}
          </button>
        ))}
      </div>

      <div className="p-6">
        {!w.session ? (
          <div>
            <p className="text-[15px] text-ink-2">
              Sign in with a passkey or a Stellar wallet to claim test USDC and deposit. Nothing here uses real money.
            </p>
            <button
              type="button"
              onClick={w.openDialog}
              className="mt-5 rounded-full bg-indigo px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-indigo-deep"
            >
              Sign in
            </button>
          </div>
        ) : (
          <>
            <dl className="num grid grid-cols-3 gap-4">
              <Stat k="Test USDC in your account" v={pos ? money(pos.usdc) : "…"} />
              <Stat k={`Your ${vault.name} position`} v={pos ? money(pos.value) : "…"} />
              <Stat k="Faucet" v={pos ? (pos.wait > 0 ? `in ${Math.ceil(pos.wait / 60)} min` : "ready") : "…"} />
            </dl>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <label className="flex flex-1 items-center rounded-xl border border-rule bg-paper px-4 focus-within:border-indigo">
                <span className="sr-only">Amount in USDC</span>
                <input
                  inputMode="decimal"
                  placeholder="Amount"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                  className="num h-12 w-full bg-transparent text-[17px] text-ink outline-none placeholder:text-slate/60"
                />
                <span className="text-sm text-slate">USDC</span>
              </label>
              <div className="flex gap-2">
                <ActionButton disabled={!canDeposit || status.kind === "working"} onClick={deposit} primary>
                  Deposit
                </ActionButton>
                <ActionButton disabled={!canWithdraw || status.kind === "working"} onClick={withdraw}>
                  Withdraw
                </ActionButton>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
              <button
                type="button"
                onClick={claim}
                disabled={status.kind === "working" || (pos?.wait ?? 0) > 0}
                className="text-indigo underline decoration-indigo/30 hover:decoration-indigo disabled:text-slate disabled:no-underline"
              >
                Claim 1,000 test USDC
              </button>
              {pos && pos.usdc > 0 && (
                <button type="button" className="text-slate hover:text-ink" onClick={() => setAmount(String(pos.usdc))}>
                  Use all {money(pos.usdc)}
                </button>
              )}
              {pos && pos.value > 0 && (
                <button type="button" className="text-slate hover:text-ink" onClick={() => setAmount(pos.value.toFixed(7))}>
                  Withdraw everything
                </button>
              )}
            </div>

            <AnimatePresence mode="wait">
              {status.kind !== "idle" && (
                <motion.div
                  key={status.kind}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ type: "spring", stiffness: 400, damping: 32 }}
                  className={`mt-5 rounded-xl px-4 py-3 text-sm ${
                    status.kind === "error" ? "bg-bad/10 text-bad" : status.kind === "done" ? "bg-good/10 text-good" : "bg-paper-2 text-ink-2"
                  }`}
                  role="status"
                >
                  {status.kind === "working" && "Confirm on your device, then wait a few seconds for Stellar to close the ledger."}
                  {status.kind === "done" && (
                    <>
                      {status.label}.{" "}
                      {status.hash && (
                        <a className="underline" href={txUrl(status.hash)}>
                          View transaction
                        </a>
                      )}
                    </>
                  )}
                  {status.kind === "error" && status.message}
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}
      </div>
    </div>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-xs text-slate">{k}</dt>
      <dd className="serif-figure mt-1 text-[24px] leading-none text-ink">{v}</dd>
    </div>
  );
}

function ActionButton({
  children,
  primary,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  primary?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <motion.button
      type="button"
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={{ type: "spring", stiffness: 500, damping: 30 }}
      disabled={disabled}
      onClick={onClick}
      className={`h-12 rounded-xl px-6 text-[14px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        primary ? "bg-indigo text-white hover:bg-indigo-deep" : "border border-rule bg-white text-ink hover:border-indigo"
      }`}
    >
      {children}
    </motion.button>
  );
}
