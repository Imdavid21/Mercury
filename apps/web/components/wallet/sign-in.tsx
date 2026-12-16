"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect } from "react";
import { useWallet } from "./wallet";

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function SignInButton() {
  const w = useWallet();
  if (w.session) {
    return (
      <div className="flex items-center gap-1.5">
        <span
          className="hidden items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[13px] text-fg-2 sm:inline-flex"
          title={w.session.address}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-good" />
          {w.session.kind === "passkey" ? "Passkey" : "Wallet"} <span className="num font-mono text-xs">{short(w.session.address)}</span>
        </span>
        <button
          type="button"
          onClick={() => w.signOut()}
          className="rounded-full px-3 py-1.5 text-[13px] text-fg-3 transition-colors hover:text-fg"
        >
          Sign out
        </button>
      </div>
    );
  }
  return (
    <button type="button" onClick={w.openDialog} className="btn btn-primary min-h-9 px-4 text-[14px]">
      Sign in
    </button>
  );
}

export function SignInDialog() {
  const w = useWallet();

  useEffect(() => {
    if (!w.dialogOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && w.closeDialog();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [w]);

  return (
    <AnimatePresence>
      {w.dialogOpen && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={w.closeDialog}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="sign-in-title"
            className="w-full max-w-[440px] rounded-t-[28px] bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-float sm:rounded-[28px]"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 28, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-5 h-1 w-9 rounded-full bg-white/20 sm:hidden" aria-hidden />
            <h2 id="sign-in-title" className="display text-[30px] text-fg">
              Sign in to use the vaults
            </h2>
            <p className="mt-2 text-[15px] text-fg-2">
              Vaults run on Stellar testnet with test USDC you can claim for free. A passkey account needs no seed phrase
              and no XLM for fees.
            </p>

            <button type="button" disabled={w.busy} onClick={w.createPasskey} className="btn btn-primary mt-6 w-full">
              Create an account with a passkey
            </button>
            <p className="mt-2 text-center text-[13px] text-fg-3">Face ID, Touch ID, Windows Hello or a security key</p>

            <div className="mt-5 divide-y divide-line overflow-hidden rounded-2xl bg-white/[0.06]">
              <button
                type="button"
                disabled={w.busy}
                onClick={w.usePasskey}
                className="block min-h-12 w-full px-4 py-3 text-left text-[15px] text-fg transition-colors hover:bg-white/[0.06] disabled:opacity-50"
              >
                I already have a Mercury passkey
              </button>
              <button
                type="button"
                disabled={w.busy}
                onClick={w.useWallet}
                className="block min-h-12 w-full px-4 py-3 text-left text-[15px] text-fg transition-colors hover:bg-white/[0.06] disabled:opacity-50"
              >
                Use a Stellar wallet
                <span className="block text-[13px] text-fg-3">Varial, xBull, Lobstr and others, set to testnet</span>
              </button>
            </div>

            <div className="mt-4 min-h-5 text-sm" aria-live="polite">
              {w.busy && <span className="text-fg-3">Waiting for your device…</span>}
              {w.error && <span className="text-bad">{w.error}</span>}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
