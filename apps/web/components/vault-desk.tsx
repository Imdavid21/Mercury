"use client";

import { fromUnits7 as fromUnits, money } from "@/lib/format";
import { useCallback, useState } from "react";
import { vaultError } from "@/lib/errors";
import { vaultNext } from "@/lib/flow";
import { fundSymbols, txUrl, VAULTS, usdcId, vaultId } from "@/lib/testnet";
import { StatusView, type Move, type Stage, type Status } from "./progress";
import { Action } from "./ui";
import { StartButtons } from "./wallet/sign-in";
import { useWallet } from "./wallet/wallet";
import { useRefresh } from "@/lib/use-refresh";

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


export interface VaultInfo {
  /** Yield the vault earns now, as a fraction. */
  apy: number;
  /** False when no market meets the floor and the vault holds cash. */
  lending: boolean;
  /** "ready" when the floor is met and the keeper has not allocated yet; "unread" when testnet did not answer. */
  state?: "lending" | "ready" | "cash" | "unread";
}

type Key = (typeof VAULTS)[number]["key"];

export function VaultDesk({ info, selected }: { info: Record<string, VaultInfo>; selected: Key }) {
  const w = useWallet();
  const tab = selected;
  const [amount, setAmount] = useState("");
  const [pos, setPos] = useState<Position | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [move, setMove] = useState<Move | null>(null);
  const vault = VAULTS.find((v) => v.key === tab)!;
  const vid = vaultId(vault.label);
  const usdc = usdcId();

  const refresh = useCallback(async () => {
    if (!w.session || !vid || !usdc) return;
    const me = w.session.address;
    try {
      const [bal, shares] = await Promise.all([w.read<bigint>(usdc, "balance", { id: me }), w.read<bigint>(vid, "balance", { id: me })]);
      const value = shares > 0n ? await w.read<bigint>(vid, "preview_redeem", { shares }) : 0n;
      setPos({ usdc: fromUnits(bal), shares, value: fromUnits(value), wait: 0 });
    } catch {
      setPos({ usdc: 0, shares: 0n, value: 0, wait: 0 });
    }
  }, [w, vid, usdc]);

  useRefresh(refresh);

  const [typed, setTyped] = useState(false);
  const act = async (label: string, m: Move | null, fn: () => Promise<string>) => {
    setMove(m);
    setStatus({ kind: "working", stage: "check" });
    try {
      const hash = await fn();
      setStatus({ kind: "done", label, hash });
      setAmount("");
      setTyped(false);
      await refresh();
    } catch (e) {
      setStatus({ kind: "error", message: vaultError(e) });
    }
  };

  const step = vaultNext({ signedIn: !!w.session, usdc: pos?.usdc ?? 0, deposited: pos?.value ?? 0 });
  // Prefill the suggested amount until the person types one. Balances load after the panel appears, so without
  // the check a slow read would overwrite what they had already typed.
  const prefill = `${step.step}:${step.amount}`;
  const [prefilled, setPrefilled] = useState("");
  if (prefilled !== prefill) {
    setPrefilled(prefill);
    if (!typed) setAmount(step.amount > 0 ? String(step.amount) : "");
  }
  const type = (v: string) => {
    setTyped(v !== "");
    setAmount(v);
  };

  const units = toUnits(amount);
  const canDeposit = !!units && units > 0n && pos !== null && fromUnits(units) <= pos.usdc;
  const canWithdraw = !!units && units > 0n && pos !== null && fromUnits(units) <= pos.value + 1e-7;

  const busy = status.kind === "working" || status.kind === "funding";
  const stage = (x: Stage) => setStatus({ kind: "working", stage: x });
  const deposit = () =>
    act(`Deposited ${money(fromUnits(units!))} USDC into ${vault.name}`, { token: "USDC", out: true, place: "tank", name: `${vault.name} vault` }, () =>
      w.call(vid, "deposit", { from: w.session!.address, amount: units! }, stage),
    );

  const withdraw = () =>
    act(`Withdrew ${money(fromUnits(units!))} USDC from ${vault.name}`, { token: "USDC", out: false, place: "tank", name: `${vault.name} vault` }, async () => {
      // Convert the USDC amount to shares at the current price, capped at what the account holds.
      const value = pos!.value || 1;
      let shares = (pos!.shares * units!) / BigInt(Math.round(value * 1e7));
      if (shares > pos!.shares) shares = pos!.shares;
      return w.call(vid, "withdraw", { from: w.session!.address, shares }, stage);
    });

  const claim = () => act("Test funds added", null, () => w.fund((landed) => setStatus({ kind: "funding", landed })));
  const here = info[vault.key];

  if (!vid) {
    return (
      <div className="card p-6 text-fg-2">
        Deposits open here when the vaults are live.
      </div>
    );
  }

  return (
    <div className="card p-6 sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[22px] font-bold tracking-[-0.03em]">Deposit</h2>
        <span className="chip" data-selected-vault>{vault.name}</span>
      </div>

      <div className="mt-6">
        {!w.session ? (
          <div>
            <StartButtons />
          </div>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-4">
              <Stat k="In your account" v={pos ? money(pos.usdc) : "…"} />
              <Stat k={`In ${vault.name}`} v={pos ? money(pos.value) : "…"} />
            </dl>
            {here?.state === "cash" && (
              <p role="note" className="mt-5 rounded-lg bg-weak-tint px-4 py-3 text-[15px] text-weak">
                {vault.name} is holding cash. No market meets its {vault.floor} floor, so a deposit earns nothing until one does.
              </p>
            )}
            {step.step === "claim" ? (
              <div className="mt-6">
                <Action primary disabled={busy} onClick={claim}>
                  Get test funds
                </Action>
              </div>
            ) : (
              <div className="mt-6">
                <label className="well flex items-center px-5">
                  <span className="sr-only">Amount in USDC</span>
                  <input
                    inputMode="decimal"
                    placeholder="Amount"
                    value={amount}
                    onChange={(e) => type(e.target.value.replace(/[^\d.]/g, ""))}
                    className="num h-16 w-full bg-transparent text-[28px] font-bold tracking-[-0.03em] text-fg outline-none placeholder:text-fg-3"
                  />
                  <button type="button" className="chip hover:text-fg" onClick={() => type(String(step.step === "withdraw" ? (pos?.value ?? 0) : (pos?.usdc ?? 0)))}>
                    Max
                  </button>
                </label>
                {units && units > 0n && pos && (
                  <p className="num mt-3 text-[14px] text-fg-2" aria-live="polite">
                    {fromUnits(units) <= pos.value + 1e-7
                      ? `Withdraw returns ${money(fromUnits(units))} USDC, no fee. ${vault.name} position after: ${money(Math.max(0, pos.value - fromUnits(units)))}.`
                      : `Deposit moves ${money(fromUnits(units))} USDC in. ${vault.name} position after: ${money(pos.value + fromUnits(units))}.`}
                  </p>
                )}
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <Action primary={step.step === "deposit"} disabled={!canDeposit || busy} onClick={deposit}>
                    Deposit
                  </Action>
                  <Action primary={step.step === "withdraw"} disabled={!canWithdraw || busy} onClick={withdraw}>
                    Withdraw
                  </Action>
                </div>
              </div>
            )}

            <StatusView status={status} move={move} symbols={fundSymbols()} href={txUrl} />
          </>
        )}
      </div>
    </div>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-[14px] text-fg-2">{k}</dt>
      <dd className="figure mt-2 text-[24px] leading-none text-fg">{v}</dd>
    </div>
  );
}
