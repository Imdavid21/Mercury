"use client";

import { fromUnits7 as num, money } from "@/lib/format";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Avatar, short } from "@/components/site-header";
import { TokenIcon } from "@/components/token-icon";
import { getTestFunds } from "@/lib/test-funds";
import { useWallet } from "@/components/wallet/wallet";
import { VAULTS, deskAssets, deskId, txUrl, usdcId, vaultId } from "@/lib/testnet";
import { ExtLink } from "@/components/ext-link";


interface State {
  usdc: number;
  assets: { symbol: string; id: string; amount: number }[];
  vaults: { name: string; value: number }[];
  debt: number;
  limit: number;
  lent: number;
}

/** Inset grouped sections, the way system settings lay out an account. */
function Group({ title, children, foot }: { title: string; children: React.ReactNode; foot?: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-2 px-4 text-[13px] font-medium text-fg-3">{title}</h2>
      <div className="card divide-y divide-line overflow-hidden">{children}</div>
      {foot && <p className="mt-2 px-4 text-[13px] text-fg-3">{foot}</p>}
    </section>
  );
}

function Row({ left, right, href }: { left: React.ReactNode; right?: React.ReactNode; href?: string }) {
  const body = (
    <div className="flex min-h-[52px] items-center justify-between gap-4 px-4 py-3">
      <div className="flex min-w-0 items-center gap-3">{left}</div>
      <div className="flex items-center gap-2 text-fg-2">
        {right}
        {href && (
          <svg width="8" height="13" viewBox="0 0 8 13" className="text-fg-3" aria-hidden>
            <path d="M1.5 1.5 6.5 6.5l-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </div>
    </div>
  );
  return href ? (
    <Link href={href} className="block transition-colors hover:bg-raised">
      {body}
    </Link>
  ) : (
    body
  );
}

export function AccountView() {
  const w = useWallet();
  const [s, setS] = useState<State | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; hash?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    if (!w.session) return;
    const me = w.session.address;
    const safe = async <T,>(p: Promise<T>, d: T) => p.catch(() => d);
    const usdc = usdcId();
    const desk = deskId();
    const assets = Object.entries(deskAssets());
    const [bal, assetBals, vaults, pos, shares] = await Promise.all([
      usdc ? safe(w.read<bigint>(usdc, "balance", { id: me }), 0n) : 0n,
      Promise.all(assets.map(async ([symbol, id]) => ({ symbol, id, amount: num(await safe(w.read<bigint>(id, "balance", { id: me }), 0n)) }))),
      Promise.all(
        VAULTS.map(async (v) => {
          const id = vaultId(v.label);
          if (!id) return { name: v.name, value: 0 };
          const sh = await safe(w.read<bigint>(id, "balance", { id: me }), 0n);
          const value = sh > 0n ? await safe(w.read<bigint>(id, "preview_redeem", { shares: sh }), 0n) : 0n;
          return { name: v.name, value: num(value) };
        }),
      ),
      desk ? safe(w.read<{ debt: bigint; limit: bigint }>(desk, "position", { who: me }), null) : null,
      desk ? safe(w.read<bigint>(desk, "shares_of", { who: me }), 0n) : 0n,
    ]);
    const lent = desk && shares > 0n ? num(await safe(w.read<bigint>(desk, "preview_redeem", { shares }), 0n)) : 0;
    setS({ usdc: num(bal), assets: assetBals, vaults, debt: num(pos?.debt), limit: num(pos?.limit), lent });
  }, [w]);

  useEffect(() => {
    void load();
    const again = () => document.visibilityState === "visible" && void load();
    window.addEventListener("focus", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener("focus", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [load]);

  if (!w.session) {
    return (
      <div className="mx-auto max-w-[560px] px-5 pt-20 text-center">
        <h1 className="display text-[36px]">Account</h1>
        <p className="mt-3 text-fg-2">Sign in to see your balances, vault positions and loans.</p>
        <button type="button" onClick={w.openDialog} className="btn btn-primary mt-6">
          Sign in or create an account
        </button>
      </div>
    );
  }

  const me = w.session.address;
  const claimAll = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const last = await getTestFunds(me);
      setMsg({ ok: true, text: "Test funds added: 1,000 USDC and 1,000 of each collateral token.", hash: last });
      await load();
    } catch (e) {
      const m = (e as Error)?.message ?? String(e);
      setMsg({ ok: false, text: m.length > 160 ? `${m.slice(0, 160)}…` : m });
    } finally {
      setBusy(false);
    }
  };

  const invested = s ? s.vaults.reduce((a, v) => a + v.value, 0) + s.lent : 0;

  return (
    <div className="mx-auto max-w-[640px] px-5 pt-12">
      <div className="flex flex-col items-center text-center">
        <Avatar address={me} size={72} />
        <h1 className="mt-4 text-[26px] font-semibold tracking-[-0.02em]">{w.session.kind === "passkey" ? "Passkey account" : "Stellar wallet"}</h1>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(me);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="num mt-1 text-[14px] text-fg-2 hover:text-fg"
        >
          {copied ? "Address copied" : `${short(me)} · copy`}
        </button>
      </div>

      <Group title="Overview">
        <Row left="Cash" right={<span className="num text-fg">{s ? `${money(s.usdc)} USDC` : "…"}</span>} />
        <Row left="Invested" right={<span className="num text-fg">{s ? `${money(invested)} USDC` : "…"}</span>} />
        <Row left="Borrowed" right={<span className="num text-fg">{s ? `${money(s.debt)} of ${money(s.limit)} USDC` : "…"}</span>} href="/borrow" />
      </Group>

      <Group title="Earn">
        {(s?.vaults ?? VAULTS.map((v) => ({ name: v.name, value: 0 }))).map((v) => (
          <Row key={v.name} left={`${v.name} vault`} right={<span className="num">{money(v.value)} USDC</span>} href="/earn" />
        ))}
        <Row left="Lent to the borrowing desk" right={<span className="num">{s ? money(s.lent) : "…"} USDC</span>} href="/borrow" />
      </Group>

      <Group title="Collateral in wallet" foot="Test tokens stand in for the real assets and carry their grades.">
        {(s?.assets ?? []).map((a) => (
          <Row key={a.symbol} left={<><TokenIcon symbol={a.symbol} size={26} /> t{a.symbol}</>} right={<span className="num">{money(a.amount)}</span>} />
        ))}
      </Group>

      <Group title="Test funds">
        <button type="button" disabled={busy} onClick={() => void claimAll()} className="block w-full px-4 py-3.5 text-left font-medium text-brand transition-colors hover:bg-raised disabled:text-fg-3">
          {busy ? "Sending test funds, about 20 seconds…" : "Get test funds, no signature needed"}
        </button>
      </Group>
      {msg && (
        <p className={`mt-2 px-4 text-[13px] ${msg.ok ? "text-good" : "text-bad"}`}>
          {msg.text}{" "}
          {msg.hash && (
            <ExtLink href={txUrl(msg.hash)} className="underline">
              View transaction
            </ExtLink>
          )}
        </p>
      )}

      <Group title="Session">
        <Row left="Network" right="Stellar testnet" />
        <Row left="Signed in with" right={w.session.kind === "passkey" ? "Passkey" : "Wallet"} />
        <button type="button" onClick={() => void w.signOut()} className="block w-full px-4 py-3.5 text-left font-medium text-bad transition-colors hover:bg-raised">
          Sign out
        </button>
      </Group>
    </div>
  );
}
