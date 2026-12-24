"use client";

import { fromUnits7 as num, money } from "@/lib/format";
import Link from "next/link";
import { useCallback, useState } from "react";
import { Avatar, short } from "@/components/site-header";
import { TokenIcon } from "@/components/token-icon";
import { DemoButton } from "@/components/wallet/sign-in";
import { SESSION_LABEL, useWallet } from "@/components/wallet/wallet";
import { VAULTS, deskAssets, deskId, txUrl, usdcId, vaultId } from "@/lib/testnet";
import { ExtLink } from "@/components/ext-link";
import { useRefresh } from "@/lib/use-refresh";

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
      <h2 className="mb-3 text-[22px] font-bold tracking-[-0.03em]">{title}</h2>
      <div className="card divide-y divide-line overflow-hidden">{children}</div>
      {foot && <p className="mt-2 text-[14px] text-fg-2">{foot}</p>}
    </section>
  );
}

function Row({ left, right, href }: { left: React.ReactNode; right?: React.ReactNode; href?: string }) {
  const body = (
    <div className="flex min-h-[56px] items-center justify-between gap-4 px-6 py-3.5">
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

  useRefresh(load);

  if (!w.session) {
    return (
      <div className="mx-auto max-w-[1240px] px-5 pt-10 sm:px-8 lg:pt-14">
        <h1 className="display text-[48px] sm:text-[72px]">Account</h1>
        <p className="mt-5 text-[19px] text-fg-2">Your balances, deposits and loans on testnet, in one place.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <DemoButton className="btn btn-primary">Start with a demo account</DemoButton>
          <button type="button" onClick={w.openDialog} className="btn btn-secondary">
            Use a passkey or a wallet
          </button>
        </div>
        {w.error && (
          <p role="alert" className="mt-5 max-w-[32rem] rounded-lg bg-bad-tint px-4 py-3 text-[15px] text-bad">
            {w.error}
          </p>
        )}
      </div>
    );
  }

  const me = w.session.address;
  const claimAll = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const last = await w.fund((text) => setMsg({ ok: true, text }));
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
        <h1 className="display mt-5 text-[32px]">{SESSION_LABEL[w.session.kind]}</h1>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(me);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="chip mt-3 hover:text-fg"
        >
          {copied ? "Address copied" : `Copy ${short(me)}`}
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
        <Row left="Lent to borrowers" right={<span className="num">{s ? money(s.lent) : "…"} USDC</span>} href="/borrow" />
      </Group>

      <Group title="Collateral" foot="Test tokens stand in for the real assets and carry their grades.">
        {(s?.assets ?? []).map((a) => (
          <Row key={a.symbol} left={<><TokenIcon symbol={a.symbol} size={26} /> t{a.symbol}</>} right={<span className="num">{money(a.amount)}</span>} />
        ))}
      </Group>

      <Group title="Test funds">
        <button type="button" disabled={busy} onClick={() => void claimAll()} className="block w-full px-6 py-4 text-left font-semibold text-brand transition-colors hover:bg-raised disabled:text-fg-3">
          {busy ? "Adding test funds…" : "Get test funds"}
        </button>
      </Group>
      {msg && (
        <p className={`mt-3 text-[14px] ${msg.ok ? "text-good" : "text-bad"}`}>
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
        <Row left="Signed in with" right={SESSION_LABEL[w.session.kind]} />
        {w.session.kind === "demo" && <Row left="Where the key lives" right="This browser only" />}
        {w.session.kind === "passkey" && <Row left="Network fees" right="Paid by a testnet key in this browser" />}
        <button type="button" onClick={() => void w.signOut()} className="block w-full px-6 py-4 text-left font-semibold text-bad transition-colors hover:bg-raised">
          Sign out
        </button>
      </Group>
    </div>
  );
}
