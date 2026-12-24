"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useCallback, useState } from "react";
import { fmtPct, money } from "@/lib/format";
import type { Grade } from "@/lib/rater/types";
import { ExtLink } from "./ext-link";
import { GradeMark } from "./grade";
import { Segmented } from "./ui";

export interface Route {
  id: string;
  name: string;
  protocol: string;
  grade: Grade;
  gradeIndex: number;
  apy: number;
  /** The one thing to know before lending here. */
  warning: string;
  /** False when only withdrawals are possible. */
  open: boolean;
}

const UNIT = 10_000_000;
const PUBLIC = "Public Global Stellar Network ; September 2015";
const toStroops = (s: string) => {
  const [w, f = ""] = s.trim().split(".");
  return /^\d+$/.test(w || "0") && /^\d*$/.test(f) ? (BigInt(w || "0") * BigInt(UNIT) + BigInt((f + "0000000").slice(0, 7))).toString() : "0";
};

async function api<T>(body: Record<string, string>): Promise<T> {
  const res = await fetch("/api/execute", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(110_000) }).catch(() => null);
  const out = res ? await res.json().catch(() => null) : null;
  if (!res?.ok) throw new Error(out?.error ?? "Mercury did not answer. Nothing was sent. Try again in a moment.");
  return out as T;
}

async function walletsKit() {
  const [{ StellarWalletsKit }, { defaultModules }] = await Promise.all([import("@creit.tech/stellar-wallets-kit/sdk"), import("@creit.tech/stellar-wallets-kit/modules/utils")]);
  StellarWalletsKit.init({ modules: defaultModules(), network: PUBLIC as Parameters<typeof StellarWalletsKit.init>[0]["network"] });
  return StellarWalletsKit;
}

type Step = { kind: "idle" } | { kind: "busy"; text: string } | { kind: "done"; text: string; hash: string } | { kind: "error"; text: string };

/**
 * Lend USDC on mainnet, or take it back. Real money: the wallet shows and signs the pool's own `submit` call,
 * already simulated, and Mercury never holds funds or keys.
 */
export function RoutePanel({ route }: { route: Route }) {
  const [account, setAccount] = useState<string | null>(null);
  const [pos, setPos] = useState<{ wallet: number; supplied: number } | null>(null);
  const [mode, setMode] = useState<"supply" | "withdraw">(route.open ? "supply" : "withdraw");
  const [amount, setAmount] = useState("");
  const [all, setAll] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [step, setStep] = useState<Step>({ kind: "idle" });
  const busy = step.kind === "busy";
  const n = Number(amount) || 0;
  const weak = route.gradeIndex < 4;

  const load = useCallback(
    async (who: string) => {
      const p = await api<{ wallet: string; supplied: string }>({ op: "position", pool: route.id, account: who });
      setPos({ wallet: Number(p.wallet) / UNIT, supplied: Number(p.supplied) / UNIT });
    },
    [route.id],
  );
  const run = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      const m = (e as Error)?.message ?? String((e as { message?: string })?.message ?? e);
      setStep({ kind: "error", text: /reject|denied|cancel|closed|abort/i.test(m) ? "Cancelled in the wallet. Nothing was sent." : m });
    }
  };

  const connect = () =>
    run(async () => {
      setStep({ kind: "busy", text: "Waiting for your wallet" });
      const kit = await walletsKit();
      const { address } = await kit.authModal();
      setAccount(address);
      setStep({ kind: "busy", text: "Reading your balances" });
      await load(address);
      setStep({ kind: "idle" });
    });

  const execute = () =>
    run(async () => {
      if (!account) return;
      setStep({ kind: "busy", text: "Simulating against the current ledger" });
      const q = await api<{ xdr: string }>({ op: "quote", pool: route.id, account, action: mode, amount: mode === "withdraw" && all ? "all" : toStroops(amount) });
      setStep({ kind: "busy", text: "Approve it in your wallet" });
      const kit = await walletsKit();
      const { signedTxXdr } = await kit.signTransaction(q.xdr, { networkPassphrase: PUBLIC, address: account });
      setStep({ kind: "busy", text: "Sending to Stellar mainnet" });
      const r = await api<{ hash: string; confirmed: boolean }>({ op: "submit", xdr: signedTxXdr });
      const what = mode === "supply" ? `Supplied ${money(n)} USDC` : `Withdrew ${all ? "everything" : `${money(n)} USDC`}`;
      setStep({ kind: "done", text: r.confirmed ? what : "Sent. The network has not confirmed it yet", hash: r.hash });
      setAmount("");
      setAll(false);
      await load(account).catch(() => undefined);
    });

  const have = mode === "supply" ? pos?.wallet : pos?.supplied;
  const tooMuch = have !== undefined && n > have + 1e-7;

  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="figure text-[34px] leading-none text-brand">{fmtPct(route.apy)}</p>
          <p className="mt-2 text-[14px] text-fg-2">Supply APY now, on mainnet</p>
        </div>
        <GradeMark grade={route.grade} />
      </div>
      <p className="mt-5 text-[14px] leading-relaxed text-fg-2">{route.warning}</p>

      {!account ? (
        <button type="button" disabled={busy} onClick={connect} className="btn btn-primary mt-6 w-full">
          {busy ? `${step.text}…` : "Connect a mainnet wallet"}
        </button>
      ) : (
        <>
          <div className="mt-6 flex justify-center">
            <Segmented
              id="route-mode"
              value={mode}
              onChange={(m) => {
                setMode(m);
                setAmount("");
                setAll(false);
                setStep({ kind: "idle" });
              }}
              options={[
                { value: "supply", label: "Supply" },
                { value: "withdraw", label: "Withdraw" },
              ]}
            />
          </div>
          <label className="well mt-4 flex items-center gap-3 px-5">
            <span className="sr-only">Amount in USDC</span>
            <input
              inputMode="decimal"
              placeholder="0.00"
              value={amount}
              onChange={(e) => {
                setAll(false);
                // A finished message belongs to the amount it was for.
                if (!busy) setStep({ kind: "idle" });
                setAmount(e.target.value.replace(/[^\d.]/g, ""));
              }}
              className="num h-16 w-full min-w-0 bg-transparent text-[28px] font-bold tracking-[-0.03em] text-fg outline-none placeholder:text-fg-3"
            />
            <span className="shrink-0 text-[15px] text-fg-2">USDC</span>
            <button
              type="button"
              className="chip shrink-0 hover:text-fg"
              onClick={() => {
                setAmount(have ? String(Math.floor(have * UNIT) / UNIT) : "");
                setAll(mode === "withdraw");
              }}
            >
              Max
            </button>
          </label>
          <p className={`num mt-3 text-[14px] ${tooMuch ? "text-weak" : "text-fg-2"}`} aria-live="polite">
            {pos ? `In your wallet ${money(pos.wallet)}. Supplied here ${money(pos.supplied)}.` : "Reading your balances…"}
            {mode === "supply" && n > 0 && !tooMuch && ` About ${money(n * route.apy)} USDC a year at today's rate.`}
          </p>
          {mode === "supply" && weak && (
            <label className="mt-4 flex items-start gap-3 text-[14px] leading-relaxed text-fg-2">
              <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-1 size-4 accent-[var(--color-brand)]" />
              I know this market is rated {route.grade}, under investment grade, and I could lose what I supply.
            </label>
          )}
          <button
            type="button"
            disabled={busy || n <= 0 || tooMuch || (mode === "supply" && (!route.open || (weak && !understood)))}
            onClick={execute}
            className="btn btn-primary mt-4 w-full"
          >
            {busy ? `${step.text}…` : mode === "supply" ? (route.open ? "Supply USDC" : "Closed to deposits") : "Withdraw USDC"}
          </button>
        </>
      )}

      {(step.kind === "done" || step.kind === "error") && (
        <p role="status" className={`mt-4 rounded-lg px-4 py-3 text-[15px] ${step.kind === "done" ? "bg-good-tint text-good" : "bg-bad-tint text-bad"}`}>
          {step.text}
          {step.kind === "done" && (
            <>
              .{" "}
              <ExtLink className="underline" href={`https://stellar.expert/explorer/public/tx/${step.hash}`}>
                View transaction
              </ExtLink>
            </>
          )}
        </p>
      )}
      <p className="mt-5 border-t border-line pt-4 text-[13px] leading-relaxed text-fg-3">
        Real USDC on Stellar mainnet. It goes from your wallet straight to the {route.protocol} pool. Mercury has no contract in between and takes no fee.
      </p>
    </div>
  );
}

/** A button that opens the panel in a dialog, for the board. */
export function RouteButton({ route }: { route: Route }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button type="button" className="btn btn-primary btn-sm" onClick={(e) => e.stopPropagation()}>
          Supply
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm" onClick={(e) => e.stopPropagation()} />
        <Dialog.Content
          aria-describedby={undefined}
          // The wallet picker opens on top of this dialog. Without this, choosing a wallet would close it.
          onInteractOutside={(e) => e.preventDefault()}
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[92vh] w-full max-w-[460px] overflow-y-auto rounded-t-2xl bg-surface p-7 shadow-float outline-none sm:bottom-auto sm:top-[10vh] sm:rounded-2xl"
        >
          <Dialog.Title className="display pr-10 text-[28px]">{route.name}</Dialog.Title>
          <p className="mb-6 mt-2 text-[14px] text-fg-2">USDC on {route.protocol}</p>
          <RoutePanel route={route} />
          <Dialog.Close className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full text-fg-3 hover:bg-fill hover:text-fg" aria-label="Close">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
              <path d="M2 2l10 10M12 2 2 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
