"use client";

import { fromUnits7 as num, money } from "@/lib/format";
import Link from "next/link";
import { useCallback, useState } from "react";
import { ActivityList } from "@/components/activity-list";
import { Avatar } from "@/components/avatar";
import { FundPath } from "@/components/progress";
import { short } from "@/components/site-header";
import { TokenIcon } from "@/components/token-icon";
import { StartButtons } from "@/components/wallet/sign-in";
import { SESSION_LABEL, useWallet } from "@/components/wallet/wallet";
import { VAULTS, deskAssets, deskId, fundSymbols, usdcId, vaultId } from "@/lib/testnet";
import { testnetActivity } from "@/lib/activity";
import { useRefresh } from "@/lib/use-refresh";
import { Figure } from "./figure";

interface State {
  usdc: number;
  /** What is in the account, and what is posted to the loan. */
  assets: { symbol: string; amount: number; posted: number }[];
  vaults: { name: string; value: number }[];
  debt: number;
  lent: number;
}

export function PortfolioView() {
  const w = useWallet();
  const [s, setS] = useState<State | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; hash?: string } | null>(null);
  const [landed, setLanded] = useState<number | null>(0);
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
      desk ? safe(w.read<{ debt: bigint; collateral: { asset: string; amount: bigint }[] }>(desk, "position", { who: me }), null) : null,
      desk ? safe(w.read<bigint>(desk, "shares_of", { who: me }), 0n) : 0n,
    ]);
    const lent = desk && shares > 0n ? num(await safe(w.read<bigint>(desk, "preview_redeem", { shares }), 0n)) : 0;
    setS({ usdc: num(bal), assets: assetBals.map((a) => ({ symbol: a.symbol, amount: a.amount, posted: num(pos?.collateral.find((c) => c.asset === a.id)?.amount) })), vaults, debt: num(pos?.debt), lent });
  }, [w]);

  useRefresh(load);
  const address = w.session?.address;
  const history = useCallback(() => (address ? testnetActivity(address) : Promise.resolve([])), [address]);

  if (!w.session) {
    return (
      <div className="mx-auto max-w-[1240px] px-4 pt-6 sm:px-8 sm:pt-10 lg:pt-14">
        <h1 className="display text-[40px] sm:text-[72px]">Portfolio</h1>
        <div className="mt-3 max-w-[340px]">
          <StartButtons />
        </div>
      </div>
    );
  }

  const me = w.session.address;
  const claimAll = async () => {
    setBusy(true);
    setLanded(0);
    setMsg(null);
    try {
      const last = await w.fund(setLanded);
      setMsg({ ok: true, text: "Test funds added", hash: last });
      await load();
    } catch (e) {
      const m = (e as Error)?.message ?? String(e);
      setMsg({ ok: false, text: m.length > 160 ? `${m.slice(0, 160)}…` : m });
    } finally {
      setBusy(false);
    }
  };

  const invested = s ? s.vaults.reduce((a, v) => a + v.value, 0) + s.lent : 0;

  const held = s?.assets.filter((a) => a.amount + a.posted > 0) ?? [];
  const deposits = [...(s?.vaults ?? []).map((v) => ({ name: `${v.name} vault`, value: v.value })), { name: "Lent to borrowers", value: s?.lent ?? 0 }].filter((d) => d.value > 0);
  const show = (n: number | undefined) => (s ? money(n ?? 0) : "…");

  return (
    <div className="mx-auto max-w-[1240px] px-4 pt-6 sm:px-8 sm:pt-10 lg:pt-14">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-4 sm:gap-5">
        <button type="button" onClick={w.reroll} aria-label="Draw another picture" title="Draw another picture" className="rounded-full transition-transform hover:scale-105 active:rotate-12">
          <Avatar address={me} roll={w.roll} size={72} className="max-sm:!size-12" />
        </button>
        <div>
          <h1 className="display text-[30px] sm:text-[56px]">Portfolio</h1>
          <p className="mt-1.5 text-[14px] text-fg-2 sm:mt-2 sm:text-[16px]">
            {SESSION_LABEL[w.session.kind]}
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(me);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="num ml-3 underline decoration-line-2 hover:text-fg"
              aria-label="Copy address"
            >
              {copied ? "Copied" : short(me)}
            </button>
          </p>
        </div>
        <button type="button" disabled={busy} onClick={() => void claimAll()} className="btn btn-secondary ml-auto max-sm:hidden">
          Get test funds
        </button>
      </div>

      {busy && (
        <div className="card mt-6 py-6">
          <FundPath symbols={fundSymbols()} landed={landed} />
        </div>
      )}
      {msg && (
        <p role="status" className={`mt-4 text-[14px] ${msg.ok ? "text-good" : "text-bad"}`}>
          {msg.text}
        </p>
      )}

      <dl className="card mt-5 grid sm:mt-8 divide-line max-sm:divide-y sm:grid-cols-3 sm:divide-x">
        <Figure k="Cash" v={show(s?.usdc)} />
        <Figure k="Earning" v={show(invested)} accent />
        <Figure k="Borrowed" v={show(s?.debt)} />
      </dl>

      <button type="button" disabled={busy} onClick={() => void claimAll()} className={`btn mt-3 w-full sm:hidden ${s && s.usdc + invested < 1 ? "btn-primary" : "btn-secondary"}`}>
        Get test funds
      </button>

      <div className="mt-8 grid items-start gap-8 sm:mt-10 sm:gap-10 lg:grid-cols-2">
        <div className="space-y-8 sm:space-y-10">
          <section aria-label="Deposits">
            <h2 className="mb-3 text-[20px] sm:mb-4 sm:text-[26px] font-bold tracking-[-0.03em]">Deposits</h2>
            <div className="card divide-y divide-line overflow-hidden">
              {deposits.map((d) => (
                <Row key={d.name} href="/earn" icon="USDC" name={d.name} value={`${money(d.value)} USDC`} />
              ))}
              {s && deposits.length === 0 && <Empty href="/earn" text="No deposits yet" action="Open Earn" />}
            </div>
          </section>
          <section aria-label="Collateral">
            <h2 className="mb-3 text-[20px] sm:mb-4 sm:text-[26px] font-bold tracking-[-0.03em]">Collateral</h2>
            <div className="card divide-y divide-line overflow-hidden">
              {held.map((a) => (
                <Row key={a.symbol} href={`/borrow?asset=${a.symbol}`} icon={a.symbol} name={a.symbol} sub={a.posted > 0 ? `${money(a.posted)} in your loan` : undefined} value={money(a.amount + a.posted)} />
              ))}
              {s && held.length === 0 && <Empty href="/borrow" text="No collateral yet" action="Open Borrow" />}
            </div>
          </section>
        </div>
        <ActivityList
          key={me}
          load={history}
          stamp={msg?.hash}
          explorer={`https://stellar.expert/explorer/testnet/${me.startsWith("C") ? "contract" : "account"}/${me}`}
          note="Read from the events Mercury's vaults and borrowing desk emit onchain. The network keeps them for about a week. The explorer has the full history, test funds included."
        />
      </div>
    </div>
  );
}

function Row({ href, icon, name, sub, value }: { href: string; icon: string; name: string; sub?: string; value: string }) {
  return (
    <Link href={href} className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-raised sm:px-6">
      <TokenIcon symbol={icon} size={32} />
      <span className="min-w-0">
        <span className="block font-semibold">{name}</span>
        {sub && <span className="num block text-[14px] text-fg-2">{sub}</span>}
      </span>
      <span className="num ml-auto font-semibold">{value}</span>
    </Link>
  );
}

function Empty({ href, text, action }: { href: string; text: string; action: string }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-4 text-fg-2 sm:px-6">
      {text}
      <Link href={href} className="btn btn-secondary btn-sm">
        {action}
      </Link>
    </div>
  );
}
