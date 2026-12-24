"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useCallback, useState } from "react";
import { fmtPct, money } from "@/lib/format";
import { WHY_WALLET, mainnetKit, useMainnetAccount } from "@/lib/mainnet-account";
import { useRefresh } from "@/lib/use-refresh";
import type { Grade } from "@/lib/rater/types";
import { GradeMark } from "./grade";
import { Info } from "./info";
import { TokenIcon } from "./token-icon";
import { ProtocolLogo } from "./protocol-logo";
import { StatusView, type Status } from "./progress";
import { Segmented, Spinner } from "./ui";
import { useWallet } from "./wallet/wallet";

export interface Route {
  id: string;
  name: string;
  protocol: string;
  logo: string | null;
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

type Step = Status;

/**
 * Lend USDC on mainnet, or take it back. Real money: the wallet shows and signs the pool's own `submit` call,
 * already simulated, and Mercury never holds funds or keys.
 */
export function RoutePanel({ route }: { route: Route }) {
  const { account, connect: pick, testnetOnly } = useMainnetAccount();
  const { session } = useWallet();
  const [pos, setPos] = useState<{ wallet: number; supplied: number } | null>(null);
  const [mode, setMode] = useState<"supply" | "withdraw">(route.open ? "supply" : "withdraw");
  const [amount, setAmount] = useState("");
  const [all, setAll] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [step, setStep] = useState<Step>({ kind: "idle" });
  const busy = step.kind === "working" || connecting;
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
      setStep({ kind: "error", message: /reject|denied|cancel|closed|abort/i.test(m) ? "Cancelled in the wallet. Nothing was sent." : m });
    }
  };

  const connect = () =>
    run(async () => {
      setConnecting(true);
      setStep({ kind: "idle" });
      try {
        await pick();
      } finally {
        setConnecting(false);
      }
    });

  const execute = () =>
    run(async () => {
      if (!account) return;
      setStep({ kind: "working", stage: "check" });
      const q = await api<{ xdr: string }>({ op: "quote", pool: route.id, account, action: mode, amount: mode === "withdraw" && all ? "all" : toStroops(amount) });
      setStep({ kind: "working", stage: "sign" });
      const kit = await mainnetKit();
      const { signedTxXdr } = await kit.signTransaction(q.xdr, { networkPassphrase: PUBLIC, address: account });
      setStep({ kind: "working", stage: "send" });
      const r = await api<{ hash: string; confirmed: boolean }>({ op: "submit", xdr: signedTxXdr });
      const what = mode === "supply" ? `Supplied ${money(n)} USDC` : `Withdrew ${all ? "everything" : `${money(n)} USDC`}`;
      setStep({ kind: "done", label: r.confirmed ? what : "Sent. The network has not confirmed it yet", hash: r.hash });
      setAmount("");
      setAll(false);
      await load(account).catch(() => undefined);
    });

  const read = useCallback(async () => {
    if (account) await load(account).catch(() => undefined);
  }, [account, load]);
  useRefresh(read);

  const have = mode === "supply" ? pos?.wallet : pos?.supplied;
  const tooMuch = have !== undefined && n > have + 1e-7;

  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="figure text-[34px] leading-none text-brand">{fmtPct(route.apy)}</p>
          <p className="mt-2 text-[14px] text-fg-2">Supply APY now</p>
        </div>
        <span className="flex items-center gap-2">
          <GradeMark grade={route.grade} />
          <Info label="Why this grade">{route.warning}</Info>
        </span>
      </div>
      <MoneyPath to={route} back={mode === "withdraw"} />

      {!account ? (
        <>
        <button type="button" disabled={busy} onClick={connect} className="btn btn-primary mt-6 w-full">
          {connecting && <Spinner />}
          Connect a mainnet wallet
        </button>
        {testnetOnly && (
          <p className="mt-3 flex items-center justify-center gap-2 text-[14px] text-fg-2">
            Why not my {session?.kind === "passkey" ? "passkey" : "demo account"}?
            <Info label="Why a separate wallet?">{WHY_WALLET}</Info>
          </p>
        )}
        </>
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
            {account && <span className="text-fg-3">{`${account.slice(0, 4)}…${account.slice(-4)}. `}</span>}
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
            {mode === "supply" ? (route.open ? "Supply USDC" : "Closed to deposits") : "Withdraw USDC"}
          </button>
        </>
      )}

      <StatusView status={step} move={{ token: "USDC", out: mode === "supply", place: "logo", logo: route.logo, name: route.protocol }} href={(h) => `https://stellar.expert/explorer/public/tx/${h}`} />
    </div>
  );
}

/** A button that opens the panel in a dialog, for the board. */
/** The whole journey of the money: your wallet, the pool, nothing between them. It turns round for a withdrawal. */
function MoneyPath({ to, back }: { to: Route; back: boolean }) {
  return (
    <div
      className="mt-6 flex items-start"
      role="img"
      aria-label={back ? `USDC goes from the ${to.protocol} pool straight to your wallet. No fee.` : `USDC goes from your wallet straight to the ${to.protocol} pool. No fee.`}
    >
      <span className="w-[76px] flex-none text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-fill">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H17v3M4 7.5V17a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2H4.5M16 13.5h.01" />
          </svg>
        </span>
        <span className="mt-2 block text-[13px] text-fg-2">Your wallet</span>
      </span>
      <span className="relative mt-6 h-0 flex-1 border-t-2 border-dashed border-fill-2">
        <span className={`coin absolute -top-[13px] ${back ? "coin-back" : ""}`}>
          <TokenIcon symbol="USDC" size={24} />
        </span>
        <span className="absolute inset-x-0 top-[26px] text-center text-[13px] text-fg-2">No fee</span>
      </span>
      <span className="w-[76px] flex-none text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-fill">
          <ProtocolLogo src={to.logo} name="" size={26} />
        </span>
        <span className="mt-2 block text-[13px] text-fg-2">{to.protocol}</span>
      </span>
    </div>
  );
}

export function RouteButton({ route, label = "Supply" }: { route: Route; label?: string }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button type="button" className="btn btn-primary btn-sm" onClick={(e) => e.stopPropagation()}>
          {label}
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
