"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import { useWallet } from "./wallet";

/** The one sign-in entry point used everywhere. */
export function SignInButton({ className = "btn btn-primary" }: { className?: string }) {
  const w = useWallet();
  return (
    <button type="button" onClick={w.openDialog} className={className}>
      Sign in
    </button>
  );
}

/** The two ways into the testnet products, side by side on every panel that needs an account. */
export function StartButtons() {
  const w = useWallet();
  const [which, setWhich] = useState<"passkey" | "demo" | null>(null);
  const go = (k: "passkey" | "demo", fn: () => Promise<void>) => () => {
    setWhich(k);
    void fn().finally(() => setWhich(null));
  };
  const passkeys = w.passkeys !== "blocked";
  return (
    <>
      <div className="mt-5 flex flex-col gap-2.5">
        {passkeys && (
          <button type="button" disabled={w.busy} onClick={go("passkey", w.continuePasskey)} className="btn btn-primary w-full">
            {which === "passkey" ? "Waiting for your device…" : "Continue with a passkey"}
          </button>
        )}
        <button type="button" disabled={w.busy} onClick={go("demo", w.startDemo)} className={`btn w-full ${passkeys ? "btn-secondary" : "btn-primary"}`}>
          {which === "demo" ? "Opening a testnet account…" : "Start with a demo account"}
        </button>
      </div>
      <button type="button" onClick={w.openDialog} className="mt-3 w-full text-center text-[14px] text-fg-3 hover:text-fg">
        More ways to sign in
      </button>
      {w.error && !w.dialogOpen && (
        <p role="alert" className="mt-4 rounded-lg bg-bad-tint px-4 py-3 text-[15px] text-bad">
          {w.error}
        </p>
      )}
    </>
  );
}

type Busy = "demo" | "passkey" | "wallet" | null;

/**
 * One dialog for every way in. A passkey leads: it makes a real smart account with nothing to install.
 * The demo account skips even the prompt. A Stellar wallet is there for people who already have one.
 */
export function SignInDialog() {
  const w = useWallet();
  const [which, setWhich] = useState<Busy>(null);
  const noAccount = !!w.error && /No Mercury account/i.test(w.error);
  const go = (k: Exclude<Busy, null>, fn: () => Promise<void>) => () => {
    setWhich(k);
    void fn().finally(() => setWhich(null));
  };
  const busy = (k: Busy) => w.busy && which === k;

  return (
    <Dialog.Root open={w.dialogOpen} onOpenChange={(o) => !o && w.closeDialog()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm" />
        <Dialog.Content data-passkeys={w.passkeys} className="fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-[460px] rounded-t-2xl bg-surface p-7 shadow-float outline-none sm:bottom-auto sm:top-[14vh] sm:rounded-2xl">
          <Dialog.Title className="display text-[32px]">Sign in to Mercury</Dialog.Title>
          <Dialog.Description className="mt-3 text-fg-2">Everything here runs on Stellar testnet with free test tokens.</Dialog.Description>

          <div className="mt-6 flex flex-col gap-2.5">
            {w.passkeys !== "blocked" && (
              <>
                <Choice
                  primary
                  disabled={w.busy}
                  onClick={go("passkey", w.createPasskey)}
                  title={busy("passkey") ? "Waiting for your device…" : "Create an account with a passkey"}
                  note="Face ID, fingerprint or PIN. No seed phrase, nothing to install."
                />
                <Choice disabled={w.busy} onClick={go("passkey", w.usePasskey)} title="Sign in with a passkey" note="For an account made in this browser." />
              </>
            )}
            <Choice
              primary={w.passkeys === "blocked"}
              disabled={w.busy}
              onClick={go("demo", w.startDemo)}
              title={busy("demo") ? "Opening a testnet account…" : "Use a demo account"}
              note="Ready in a few seconds, with no prompts."
            />
            <Choice
              disabled={w.busy}
              onClick={go("wallet", w.useWallet)}
              title={busy("wallet") ? "Waiting for your wallet…" : "Connect a Stellar wallet"}
              note="Freighter, xBull, Lobstr and others, set to testnet."
            />
          </div>

          {w.error && (
            <p role="alert" className="mt-4 rounded-lg bg-bad-tint px-4 py-3 text-[15px] text-bad">
              {noAccount ? "No account in this browser uses that passkey. Create one with a passkey above." : w.error}
            </p>
          )}

          <p className="mt-5 border-t border-line pt-4 text-[13px] leading-relaxed text-fg-3">
            The demo account is a testnet key kept in this browser. With a passkey, a second testnet key in this browser
            pays network fees and nothing else. On mainnet a relayer would pay them.
          </p>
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

function Choice({ title, note, onClick, disabled, primary }: { title: string; note: string; onClick: () => void; disabled?: boolean; primary?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex w-full flex-col items-start rounded-xl px-5 py-3.5 text-left transition-colors disabled:opacity-60 ${
        primary ? "bg-white text-black hover:bg-brand" : "bg-fill text-fg shadow-[inset_0_0_0_1px_var(--color-line-2)] hover:bg-fill-2"
      }`}
    >
      <span className="font-semibold">{title}</span>
      <span className={`mt-0.5 text-[13.5px] ${primary ? "text-black/65" : "text-fg-3"}`}>{note}</span>
    </button>
  );
}
