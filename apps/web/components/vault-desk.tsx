"use client";

import { fromUnits7 as fromUnits, money } from "@/lib/format";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { vaultNext } from "@/lib/flow";
import { getTestFunds } from "@/lib/test-funds";
import { txUrl, VAULTS, usdcId, vaultId } from "@/lib/testnet";
import { Action } from "./ui";
import { useWallet } from "./wallet/wallet";
import { ExtLink } from "@/components/ext-link";

const UNIT = 10_000_000n;
const toUnits = (s: string) => {
  const [w, f = ""] = s.trim().split(".");
  if (!/^\d*$/.test(w) || !/^\d*$/.test(f)) return null;
  return BigInt(w || "0") * UNIT + BigInt((f + "0000000").slice(0, 7));
};

interface Position {
  usdc: number;
  shares: bigint;
  value: number;
  wait: number;
}

type Status = { kind: "idle" } | { kind: "working"; label: string } | { kind: "done"; label: string; hash: string } | { kind: "error"; message: string };

export interface VaultInfo {
  /** Yield the vault earns now, as a fraction. */
  apy: number;
  /** False when no market meets the floor and the vault holds cash. */
  lending: boolean;
}

type Key = (typeof VAULTS)[number]["key"];

export function VaultDesk({ info, selected, onSelect }: { info: Record<string, VaultInfo>; selected?: Key; onSelect?: (k: Key) => void }) {
  const w = useWallet();
  const [own, setOwn] = useState<Key>("core");
  const tab = selected ?? own;
  const setTab = onSelect ?? setOwn;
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
      const [bal, shares] = await Promise.all([w.read<bigint>(usdc, "balance", { id: me }), w.read<bigint>(vid, "balance", { id: me })]);
      const value = shares > 0n ? await w.read<bigint>(vid, "preview_redeem", { shares }) : 0n;
      setPos({ usdc: fromUnits(bal), shares, value: fromUnits(value), wait: 0 });
    } catch {
      setPos({ usdc: 0, shares: 0n, value: 0, wait: 0 });
    }
  }, [w, vid, usdc]);

  useEffect(() => {
    void refresh();
    const again = () => document.visibilityState === "visible" && void refresh();
    window.addEventListener("focus", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener("focus", again);
      document.removeEventListener("visibilitychange", again);
    };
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

  const step = vaultNext({ signedIn: !!w.session, usdc: pos?.usdc ?? 0, deposited: pos?.value ?? 0 });
  useEffect(() => {
    setAmount(step.amount > 0 ? String(step.amount) : "");
  }, [step.step, step.amount]);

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

  const claim = () => act("Test funds added", () => getTestFunds(w.session!.address));
  const here = info[vault.key];

  if (!vid) {
    return (
      <div className="card p-6 text-fg-2">
        The testnet vaults are being redeployed. This panel opens when they are live again.
      </div>
    );
  }

  return (
    <div className="overflow-hidden card">
      <div className="flex border-b border-line" role="tablist" aria-label="Choose a vault">
        {VAULTS.map((v) => (
          <button
            key={v.key}
            type="button"
            role="tab"
            aria-selected={tab === v.key}
            onClick={() => setTab(v.key)}
            className="relative flex-1 px-4 py-3.5 text-left"
          >
            <span className={`block text-[15px] font-semibold ${tab === v.key ? "text-fg" : "text-fg-3"}`}>{v.name}</span>
            <span className="block text-xs text-fg-3">
              {info[v.key] ? (info[v.key].lending ? `${(info[v.key].apy * 100).toFixed(2)}% APY` : "Holding cash") : `Floor ${v.floor}`}
            </span>
            {tab === v.key && (
              <motion.span layoutId="desk-tab" className="absolute inset-x-0 bottom-0 h-[2px] bg-brand" transition={{ type: "spring", stiffness: 500, damping: 40 }} />
            )}
          </button>
        ))}
      </div>

      <div className="p-6">
        {!w.session ? (
          <div>
            <p className="text-[15px] text-fg-2">
              Deposit test USDC into a vault. Nothing here uses real money.
            </p>
            <button type="button" onClick={w.openDialog} className="btn btn-primary mt-5">
              Sign in to deposit
            </button>
          </div>
        ) : (
          <>
            <dl className="num grid grid-cols-2 gap-4">
              <Stat k="USDC in your account" v={pos ? money(pos.usdc) : "…"} />
              <Stat k={`Your ${vault.name} position`} v={pos ? money(pos.value) : "…"} />
            </dl>
            {here && !here.lending && (
              <p role="note" className="mt-5 rounded-lg bg-weak-tint px-4 py-3 text-[14px] text-fg">
                {vault.name} is holding cash: no market meets its {vault.floor} floor right now, so a deposit earns nothing until one does.
              </p>
            )}

            {step.step === "claim" ? (
              <div className="mt-6">
                <p className="mb-3 text-[15px] text-fg-2">Get 1,000 test USDC to deposit. No signature needed.</p>
                <Action primary disabled={status.kind === "working"} onClick={claim}>
                  Get test funds
                </Action>
              </div>
            ) : (
              <div className="mt-6">
                <label className="flex items-center rounded-lg bg-surface px-4 ring-1 ring-line-2 transition-shadow focus-within:ring-2 focus-within:ring-brand">
                  <span className="sr-only">Amount in USDC</span>
                  <input
                    inputMode="decimal"
                    placeholder="Amount"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                    className="num h-12 w-full bg-transparent text-[17px] text-fg outline-none placeholder:text-fg-3"
                  />
                  <button type="button" className="text-[13px] font-medium text-brand" onClick={() => setAmount(String(step.step === "withdraw" ? (pos?.value ?? 0) : (pos?.usdc ?? 0)))}>
                    Max
                  </button>
                </label>
                {units && units > 0n && pos && (
                  <p className="num mt-2 text-[13px] text-fg-3" aria-live="polite">
                    {fromUnits(units) <= pos.value + 1e-7
                      ? `Withdraw returns ${money(fromUnits(units))} USDC, no fee. ${vault.name} position after: ${money(Math.max(0, pos.value - fromUnits(units)))}.`
                      : `Deposit moves ${money(fromUnits(units))} USDC in. ${vault.name} position after: ${money(pos.value + fromUnits(units))}.`}
                  </p>
                )}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Action primary={step.step === "deposit"} disabled={!canDeposit || status.kind === "working"} onClick={deposit}>
                    Deposit
                  </Action>
                  <Action primary={step.step === "withdraw"} disabled={!canWithdraw || status.kind === "working"} onClick={withdraw}>
                    Withdraw
                  </Action>
                </div>
              </div>
            )}

            <AnimatePresence mode="wait">
              {status.kind !== "idle" && (
                <motion.div
                  key={status.kind}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ type: "spring", stiffness: 400, damping: 32 }}
                  className={`mt-5 rounded-lg px-4 py-3 text-sm ${
                    status.kind === "error" ? "bg-bad-tint text-bad" : status.kind === "done" ? "bg-good-tint text-good" : "bg-fill text-fg-2"
                  }`}
                  role="status"
                >
                  {status.kind === "working" && (status.label === "Test funds added" ? "Sending test funds. This takes about 20 seconds." : "Confirm on your device, then wait a few seconds for Stellar to close the ledger.")}
                  {status.kind === "done" && (
                    <>
                      {status.label}.{" "}
                      {status.hash && (
                        <ExtLink className="underline" href={txUrl(status.hash)}>
                          View transaction
                        </ExtLink>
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
      <dt className="text-xs text-fg-3">{k}</dt>
      <dd className="figure mt-1 text-[22px] leading-none text-fg">{v}</dd>
    </div>
  );
}
