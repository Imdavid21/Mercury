import Link from "next/link";
import { DeskLend } from "@/components/desk-lend";
import { EarnVaults, type VaultCard } from "@/components/earn-vaults";
import { TIERS } from "@/lib/allocate";
import { view } from "@/lib/chain/soroban";
import { fmtAgo, fmtPct, fmtUsd, shortId } from "@/lib/format";
import { getHistory } from "@/lib/history";
import { nudgeKeeper } from "@/lib/keeper/nudge";
import { getSnapshot, getTestnetSnapshot } from "@/lib/rater/blend";
import { GRADES } from "@/lib/rater/types";
import { TESTNET, VAULTS, contractUrl, deskAssets, deskId, txUrl } from "@/lib/testnet";
import { displayName } from "@/lib/board";
import { ExtLink } from "@/components/ext-link";
import { soft } from "@/lib/soft";

/** Rebuilt at most once a minute; the mainnet snapshot underneath is shared and refreshed every five. */
export const revalidate = 60;
/** Room for a background keeper round started by nudgeKeeper. */
export const maxDuration = 300;
export const metadata = { title: "Earn", description: "USDC vaults that only lend to Stellar markets graded at or above their floor.", alternates: { canonical: "/earn" } };

async function vaultState(id: string, source: string, pool: string) {
  try {
    const [total, allocations] = await Promise.all([
      view<bigint>(id, "total_assets", [], source),
      view<{ market: string; amount: bigint }[]>(id, "allocations", [], source),
    ]);
    const inPool = Number(allocations.find((a) => a.market === pool)?.amount ?? 0n) / 1e7;
    return { total: Number(total) / 1e7, inPool };
  } catch {
    return null;
  }
}

const BLEND_STACK = /BLND|emitter|Comet|backstop|factory|Pool oracle|^Blend pool$/;

export default async function Earn() {
  const [main, test, history] = await Promise.all([getSnapshot().catch(soft("mainnet snapshot")), getTestnetSnapshot().catch(soft("testnet snapshot")), getHistory()]);
  const pool = TESTNET.contracts["Blend pool"];
  nudgeKeeper(history.latest);
  const testPool = test?.markets.find((m) => m.id === pool) ?? null;
  const poolApy = testPool?.inputs.market.supplyApy ?? 0;
  const source = TESTNET.keeper ?? TESTNET.accounts?.deployer ?? "";
  const states = TESTNET.deployed && source ? await Promise.all(VAULTS.map((v) => vaultState(TESTNET.contracts[v.label], source, pool))) : VAULTS.map(() => null);
  const mainnet = main?.markets ?? [];
  const desk = deskId();
  const [deskCfg, deskUtil] = desk && source
    ? await Promise.all([
        view<{ rate_bps: number }>(desk, "config", [], source).catch(soft("desk config")),
        view<number>(desk, "utilization_bps", [], source).catch(soft("desk utilization")),
      ])
    : [null, null];

  const cards: VaultCard[] = VAULTS.map((v, i) => {
    const tier = TIERS.find((t) => t.name === v.name)!;
    const floor = GRADES.indexOf(tier.floor);
    const admitted = mainnet.filter((m) => m.gradeIndex >= floor);
    const admittedUsd = admitted.reduce((a, m) => a + m.inputs.market.suppliedUsd, 0);
    const s = states[i];
    const lending = testPool ? testPool.gradeIndex >= floor : false;
    const lentShare = s && s.total > 0 ? s.inPool / s.total : lending ? 1 - tier.bufferBps / 10_000 : 0;
    return {
      key: v.key,
      name: v.name,
      floor: tier.floor,
      apy: lending ? poolApy * lentShare : 0,
      lending,
      total: s ? s.total : null,
      lentShare,
      admits: admitted.length,
      of: mainnet.length,
      admitsUsd: fmtUsd(admittedUsd),
      mainnetApy: admittedUsd > 0 ? admitted.reduce((a, m) => a + m.inputs.market.supplyApy * m.inputs.market.suppliedUsd, 0) / admittedUsd : null,
      caps: `At most ${fmtPct(tier.maxMarketBps / 10_000, 0)} in one market, ${fmtPct(tier.bufferBps / 10_000, 0)} kept liquid.`,
    };
  });

  const rounds = history.latest;
  const recent = history.actions.slice(0, 6);
  const names = new Map<string, string>([...(main?.markets ?? []), ...(test?.markets ?? [])].map((m) => [m.id, displayName(m.inputs.poolName)]));
  // The borrowing contract rates each collateral token under its own address.
  if (desk) for (const [symbol, token] of Object.entries(deskAssets())) names.set(`${desk}:${token}`, `t${symbol} collateral`);

  return (
    <div className="mx-auto max-w-[1240px] px-5 pt-12 sm:px-8">
      <h1 className="display text-[40px] sm:text-[52px]">Earn</h1>
      <p className="mt-3 max-w-[40rem] text-[17px] text-fg-2">USDC vaults that only lend to markets graded at or above their floor, checked onchain before every move.</p>

      <div className="mt-10">
        <EarnVaults cards={cards} />
      </div>
      {testPool && (
        <p className="mt-4 text-[14px] text-fg-2">
          On testnet the vaults lend into one Blend pool, graded{" "}
          <Link href={`/markets/${testPool.id}`} className="font-medium text-brand hover:underline">
            {testPool.grade} by the same methodology
          </Link>{" "}
          and paying {fmtPct(poolApy)} to suppliers.
        </p>
      )}

      <div className="mt-10">
        <DeskLend rateBps={deskCfg ? Number(deskCfg.rate_bps) : null} utilization={deskUtil === null ? null : Number(deskUtil) / 10_000} />
      </div>

      <div className="mt-14 grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="text-[17px] font-semibold">Keeper activity</h2>
          <p className="mt-1 text-[13px] text-fg-3">
            {rounds ? `Last round ${fmtAgo(rounds)}, read from the ratings contract. Runs every 30 minutes.` : "Runs every 30 minutes."}
          </p>
          {recent.length > 0 && (
            <ul className="card mt-4 divide-y divide-line text-[14px]">
              {recent.map((a) => (
                <li key={`${a.key}-${a.at}`} className="flex items-center justify-between gap-4 px-4 py-2.5">
                  <span className="min-w-0 truncate text-fg-2">
                    <span className="font-medium text-fg">{names.get(a.key) ?? names.get(a.pool) ?? shortId(a.pool)}</span>{" "}
                    {a.kind === "assigned" ? `rated ${a.to}` : `${a.kind === "upgrade" ? "upgraded" : "downgraded"} to ${a.to}`}
                    <span className="text-fg-3">, {fmtAgo(a.at)}</span>
                  </span>
                  <ExtLink href={txUrl(a.tx)} className="text-[13px] text-brand hover:underline">
                    View transaction
                  </ExtLink>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h2 className="text-[17px] font-semibold">Contracts</h2>
          <p className="mt-1 text-[13px] text-fg-3">Stellar testnet{TESTNET.deployedAt ? `, deployed ${new Date(TESTNET.deployedAt).toUTCString().slice(5, 22)} UTC` : ""}.</p>
          <details className="card group mt-4 px-4 py-3">
            <summary className="cursor-pointer list-none text-[14px] font-medium text-brand">
              <span className="group-open:hidden">Show {Object.keys(TESTNET.contracts).length} contract addresses</span>
              <span className="hidden group-open:inline">Hide contract addresses</span>
            </summary>
            <dl className="mt-3 divide-y divide-line text-[14px]">
              {Object.entries(TESTNET.contracts)
                .sort(([a], [b]) => Number(BLEND_STACK.test(a)) - Number(BLEND_STACK.test(b)))
                .map(([name, id]) => (
                  <div key={name} className="flex items-center justify-between gap-4 py-2">
                    <dt className="text-fg-2">{name}</dt>
                    <dd>
                      <ExtLink href={contractUrl(id)} className="num text-[13px] text-brand hover:underline">
                        {shortId(id)}
                      </ExtLink>
                    </dd>
                  </div>
                ))}
            </dl>
          </details>
        </section>
      </div>
    </div>
  );
}
