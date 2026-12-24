"use client";

import { useCallback, useState } from "react";
import { ActivityList } from "@/components/activity-list";
import { Avatar } from "@/components/avatar";
import { GradeMark } from "@/components/grade";
import { Info } from "@/components/info";
import { ProtocolLogo } from "@/components/protocol-logo";
import { RouteButton, type Route } from "@/components/route-panel";
import { short } from "@/components/site-header";
import { mainnetActivity } from "@/lib/activity";
import { fmtPct, fromUnits7, money } from "@/lib/format";
import { WHY_WALLET, useMainnetAccount } from "@/lib/mainnet-account";
import { useRefresh } from "@/lib/use-refresh";
import { Figure } from "./figure";

/** Real USDC: what the connected wallet holds and has supplied to the pools on the board. */
export function MainnetView({ pools }: { pools: Route[] }) {
  const { account, connect, forget, testnetOnly } = useMainnetAccount();
  const [held, setHeld] = useState<{ wallet: number; in: Record<string, number>; missed: number } | null>(null);

  const load = useCallback(async () => {
    if (!account) return;
    const ask = async (pool: string) => {
      const res = await fetch("/api/execute", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "position", pool, account }) }).catch(() => null);
      return res?.ok ? ((await res.json()) as { wallet: string; supplied: string }) : null;
    };
    const all = await Promise.all(pools.map((p) => ask(p.id)));
    const got = all.find(Boolean);
    setHeld({
      wallet: got ? fromUnits7(BigInt(got.wallet)) : 0,
      in: Object.fromEntries(pools.map((p, i) => [p.id, all[i] ? fromUnits7(BigInt(all[i]!.supplied)) : 0])),
      missed: all.filter((a) => !a).length,
    });
  }, [account, pools]);
  useRefresh(load);
  const history = useCallback(() => (account ? mainnetActivity(account, pools) : Promise.resolve([])), [account, pools]);

  if (!account) {
    return (
      <div className="mx-auto max-w-[1240px] px-4 pt-6 sm:px-8 sm:pt-10 lg:pt-14">
        <h1 className="display text-[40px] sm:text-[72px]">Portfolio</h1>
        <div className="mt-8 flex items-center gap-3">
          <button type="button" onClick={() => void connect().catch(() => undefined)} className="btn btn-primary">
            Connect a Stellar wallet
          </button>
          {testnetOnly && <WhyWallet />}
        </div>
      </div>
    );
  }

  const mine = pools.filter((p) => (held?.in[p.id] ?? 0) > 0);
  const supplied = mine.reduce((t, p) => t + held!.in[p.id], 0);
  const year = mine.reduce((t, p) => t + held!.in[p.id] * p.apy, 0);
  const show = (n: number) => (held ? money(n) : "…");
  return (
    <div className="mx-auto max-w-[1240px] px-4 pt-6 sm:px-8 sm:pt-10 lg:pt-14">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-4 sm:gap-5">
        <Avatar address={account} size={72} className="max-sm:!size-12" />
        <div>
          <h1 className="display text-[30px] sm:text-[56px]">Portfolio</h1>
          <p className="num mt-1.5 text-[14px] text-fg-2 sm:mt-2 sm:text-[16px]">
            {short(account)}
            <button type="button" onClick={() => void connect().catch(() => undefined)} className="ml-3 underline decoration-line-2 hover:text-fg">
              Change
            </button>
            <button type="button" onClick={forget} className="ml-3 underline decoration-line-2 hover:text-fg">
              Disconnect
            </button>
          </p>
        </div>
      </div>
      <dl className="card mt-5 grid sm:mt-8 divide-line max-sm:divide-y sm:grid-cols-3 sm:divide-x">
        <Figure k="In your wallet" v={show(held?.wallet ?? 0)} />
        <Figure k="Supplied" v={show(supplied)} />
        <Figure k="Earning a year" v={show(year)} accent />
      </dl>
      {!!held?.missed && <p className="mt-3 text-[14px] text-weak">{held.missed === pools.length ? "Mainnet did not answer." : `${held.missed} pools did not answer, so this may be missing a deposit.`}</p>}
      <div className="mt-8 grid items-start gap-8 sm:mt-10 sm:gap-10 lg:grid-cols-2">
        <section aria-label="Deposits">
          <h2 className="mb-3 text-[20px] sm:mb-4 sm:text-[26px] font-bold tracking-[-0.03em]">Deposits</h2>
          <ul className="card divide-y divide-line">
            {(mine.length ? mine : pools.filter((p) => p.open)).map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-5 py-4 sm:px-6">
                <ProtocolLogo src={p.logo} name={p.protocol} size={32} />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{p.name}</span>
                  <span className="num block text-[14px] text-fg-2">{mine.length ? `${money(held!.in[p.id])} USDC` : `${fmtPct(p.apy)} APY`}</span>
                </span>
                <span className="ml-auto flex items-center gap-3">
                  <GradeMark grade={p.grade} />
                  <RouteButton route={p} label={mine.length ? "Manage" : "Supply"} />
                </span>
              </li>
            ))}
          </ul>
        </section>
        <ActivityList
          key={account}
          load={history}
          explorer={`https://stellar.expert/explorer/public/account/${account}`}
          note="USDC this wallet moved in or out of the pools on Mercury's board, on any site. Read from Stellar's own history, up to its latest 1,000 operations."
        />
      </div>
    </div>
  );
}

function WhyWallet() {
  return (
    <Info label="Why a separate wallet?">{WHY_WALLET}</Info>
  );
}
