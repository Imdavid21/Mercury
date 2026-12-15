"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect } from "react";
import { useWallet } from "./wallet";

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function SignInButton({ tone = "paper" }: { tone?: "paper" | "night" }) {
  const w = useWallet();
  if (w.session) {
    return (
      <div className="flex items-center gap-2">
        <span
          className={`hidden items-center gap-2 rounded-full px-3 py-1.5 text-[13px] sm:inline-flex ${
            tone === "night" ? "bg-white/10 text-lilac" : "bg-paper-2 text-ink-2"
          }`}
          title={w.session.address}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-good" />
          {w.session.kind === "passkey" ? "Passkey" : "Wallet"} <span className="num font-mono text-xs">{short(w.session.address)}</span>
        </span>
        <button
          type="button"
          onClick={() => w.signOut()}
          className={`rounded-full px-3 py-1.5 text-[13px] transition-colors ${tone === "night" ? "text-lilac hover:text-white" : "text-slate hover:text-ink"}`}
        >
          Sign out
        </button>
      </div>
    );
  }
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.97 }}
      transition={{ type: "spring", stiffness: 500, damping: 30 }}
      onClick={w.openDialog}
      className="rounded-full bg-indigo px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-indigo-deep"
    >
      Sign in
    </motion.button>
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
          className="fixed inset-0 z-50 flex items-end justify-center bg-night/50 p-4 backdrop-blur-sm sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={w.closeDialog}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="sign-in-title"
            className="w-full max-w-[420px] rounded-2xl bg-paper p-6 shadow-[0_30px_80px_rgba(11,16,51,0.35)]"
            initial={{ y: 24, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 16, opacity: 0, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="sign-in-title" className="display text-[28px] leading-tight text-ink">
              Sign in to use the vaults
            </h2>
            <p className="mt-2 text-sm text-ink-2">
              Vaults run on Stellar testnet with test USDC you can claim for free. A passkey account needs no seed phrase
              and no XLM for fees.
            </p>

            <div className="mt-6 space-y-2.5">
              <button
                type="button"
                disabled={w.busy}
                onClick={w.createPasskey}
                className="flex w-full items-center justify-between rounded-xl bg-indigo px-4 py-3.5 text-left text-white transition-colors hover:bg-indigo-deep disabled:opacity-60"
              >
                <span>
                  <span className="block text-[15px] font-semibold">Create an account with a passkey</span>
                  <span className="block text-xs text-lilac">Face ID, Touch ID, Windows Hello or a security key</span>
                </span>
              </button>
              <button
                type="button"
                disabled={w.busy}
                onClick={w.usePasskey}
                className="w-full rounded-xl border border-rule bg-white px-4 py-3 text-left text-[14px] font-medium text-ink transition-colors hover:border-indigo disabled:opacity-60"
              >
                I already have a Mercury passkey
              </button>
              <button
                type="button"
                disabled={w.busy}
                onClick={w.useWallet}
                className="w-full rounded-xl border border-rule bg-white px-4 py-3 text-left text-[14px] font-medium text-ink transition-colors hover:border-indigo disabled:opacity-60"
              >
                Use a Stellar wallet
                <span className="block text-xs font-normal text-slate">Varial, xBull, Lobstr and others, set to testnet</span>
              </button>
            </div>

            <div className="mt-4 min-h-5 text-sm" aria-live="polite">
              {w.busy && <span className="text-slate">Waiting for your device…</span>}
              {w.error && <span className="text-bad">{w.error}</span>}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
