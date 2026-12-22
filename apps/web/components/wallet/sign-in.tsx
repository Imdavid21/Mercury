"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import { useWallet } from "./wallet";
import { ExtLink } from "@/components/ext-link";

/** The one sign-in entry point used everywhere. */
export function SignInButton({ className = "btn btn-primary" }: { className?: string }) {
  const w = useWallet();
  return (
    <button type="button" onClick={w.openDialog} className={className}>
      Sign in
    </button>
  );
}

/** One dialog for signing in and signing up: a passkey first, a Stellar wallet as the alternative. */
export function SignInDialog() {
  const w = useWallet();
  const [creating, setCreating] = useState(false);
  const noAccount = !!w.error && /No Mercury account/i.test(w.error);
  const noPasskeys = w.passkeys === "blocked";

  return (
    <Dialog.Root
      open={w.dialogOpen}
      onOpenChange={(o) => {
        if (!o) {
          w.closeDialog();
          setCreating(false);
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[rgb(11_19_36/0.35)] backdrop-blur-[2px] data-[state=open]:animate-in" />
        <Dialog.Content data-passkeys={w.passkeys} className="fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-[420px] rounded-t-[20px] bg-surface p-6 shadow-float outline-none sm:bottom-auto sm:top-[18vh] sm:rounded-2xl">
          <Dialog.Title className="text-[22px] font-semibold tracking-[-0.02em]">{creating ? "Create your account" : "Sign in to Mercury"}</Dialog.Title>
          <Dialog.Description className="mt-1 text-[14px] text-fg-2">
            {noPasskeys
              ? "Connect a Stellar wallet such as Freighter, xBull or Lobstr. Everything runs on testnet with free test tokens."
              : creating
                ? "Your device makes a passkey and a Stellar account for it. No seed phrase, no password."
                : "Use the passkey on this device, or a Stellar wallet. Everything runs on testnet with free test tokens."}
          </Dialog.Description>

          <div className="mt-6 flex flex-col gap-2.5">
            {noPasskeys ? null : creating ? (
              <button type="button" disabled={w.busy} onClick={() => void w.createPasskey()} className="btn btn-primary w-full">
                {w.busy ? "Creating…" : "Create with passkey"}
              </button>
            ) : (
              <button type="button" disabled={w.busy} onClick={() => void w.usePasskey()} className="btn btn-primary w-full">
                {w.busy ? "Waiting for your device…" : "Continue with passkey"}
              </button>
            )}
            <button type="button" disabled={w.busy} onClick={() => void w.useWallet()} className={`btn w-full ${noPasskeys ? "btn-primary" : "btn-secondary"}`}>
              {noPasskeys ? "Connect a Stellar wallet" : "Use a Stellar wallet"}
            </button>
          </div>
          {noPasskeys && (
            <p role="note" className="mt-4 rounded-lg bg-fill px-3.5 py-2.5 text-[13px] text-fg-2">
              Passkey accounts are switched off here for now: the Stellar relayer that creates them does not accept requests from this site yet.
            </p>
          )}

          {w.error && (
            <p role="alert" className="mt-4 rounded-lg bg-bad-tint px-3.5 py-2.5 text-[14px] text-bad">
              {noAccount ? (
                <>
                  This device has no Mercury passkey yet.{" "}
                  <button type="button" className="font-medium underline" onClick={() => setCreating(true)}>
                    Create one now
                  </button>
                </>
              ) : (
                w.error
              )}
            </p>
          )}

          <p className="mt-5 border-t border-line pt-4 text-center text-[14px] text-fg-2">
            {noPasskeys ? (
              <>
                No wallet yet?{" "}
                <ExtLink href="https://www.freighter.app" className="font-medium text-brand hover:underline">
                  Get Freighter
                </ExtLink>
              </>
            ) : creating ? (
              <>
                Already have one?{" "}
                <button type="button" className="font-medium text-brand hover:underline" onClick={() => setCreating(false)}>
                  Sign in
                </button>
              </>
            ) : (
              <>
                New to Mercury?{" "}
                <button type="button" className="font-medium text-brand hover:underline" onClick={() => setCreating(true)}>
                  Create an account
                </button>
              </>
            )}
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
