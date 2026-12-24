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
      view<{ market: string; amount: bigint; grade?: number | null }[]>(id, "allocations", [], source),
    ]);
    const here = allocations.find((a) => a.market === pool);
    // The grade the vault acts on: the one in force in the ratings contract, which trails a raise by its delay.
    const inForce = here?.grade === undefined || here.grade === null ? null : Number(here.grade);
    return { total: Number(total) / 1e7, inPool: Number(here?.amount ?? 0n) / 1e7, inForce };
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
    const inForce = s ? s.inForce : (testPool?.gradeIndex ?? null);
    const eligible = inForce !== null && inForce >= floor;
    const lentShare = s && s.total > 0 ? s.inPool / s.total : 0;
    const state: VaultCard["state"] = !s ? "unread" : !eligible ? "cash" : lentShare > 0 ? "lending" : "ready";
    return {
      key: v.key,
      name: v.name,
      floor: tier.floor,
      apy: state === "lending" ? poolApy * lentShare : 0,
      lending: state === "lending",
      state,
      why: !s
        ? "Testnet did not answer"
        : inForce === null
          ? "The test pool has no grade in force"
          : !eligible
            ? `The test pool is ${GRADES[inForce]}, under the floor, so the vault holds cash`
            : state === "ready"
              ? `The test pool is ${GRADES[inForce]}, at or above the floor. The keeper lends on its next round`
              : `The test pool is ${GRADES[inForce]}, at or above the floor`,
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
    <div className="mx-auto max-w-[1240px] px-5 pt-10 sm:px-8 lg:pt-14">
      <h1 className="display text-[48px] sm:text-[72px]">Earn</h1>
      <p className="mt-5 max-w-[36rem] text-[19px] leading-relaxed text-fg-2">USDC vaults that lend only to markets at or above a grade floor. The vault contract enforces it.</p>

      <div className="mt-10">
        <EarnVaults cards={cards} />
      </div>
      {testPool && (
        <p className="mt-5 text-[15px] text-fg-2">
          The test vaults lend into one testnet pool,{" "}
          <Link href={`/markets/${testPool.id}`} className="font-semibold text-fg underline decoration-line-2 hover:text-brand">
            which scores {testPool.score} today
          </Link>
          {" "}
          and pays {fmtPct(poolApy)}. Vaults act on the grade in force onchain, shown on each card.
        </p>
      )}

      <div className="mt-6">
        <DeskLend rateBps={deskCfg ? Number(deskCfg.rate_bps) : null} utilization={deskUtil === null ? null : Number(deskUtil) / 10_000} />
      </div>

      <h2 className="display mt-16 text-[32px] sm:text-[40px]">What the vault contract enforces</h2>
      <div className="mt-6 grid gap-6 md:grid-cols-3">
        <Rule
          title="The floor, on every move"
          body="The keeper proposes where funds go. The vault checks each market's grade in the ratings contract before it sends a single unit, and refuses a market below the floor or with a grade more than a day old."
        />
        <Rule
          title="Out is open to anyone"
          body="When a market falls below the floor or its grade goes stale, anyone can call exit_market and the vault pulls everything back. A cut takes effect at once. A raise waits an hour, so a wrong or stolen rater key cannot pull funds in on the spot."
        />
        <Rule
          title="Caps and a buffer"
          body="One market can hold only a set share of the vault, the vault can be only a set share of a market, and a slice stays idle for withdrawals. A rebalance that loses more than 0.1% of the vault's value is rejected whole."
        />
      </div>

      <div className="mt-16 grid gap-6 lg:grid-cols-2">
        <section className="card min-w-0 self-start p-6 sm:p-7">
          <h2 className="text-[22px] font-bold tracking-[-0.03em]">Keeper activity</h2>
          <p className="mt-1 text-[14px] text-fg-2">{rounds ? `Last round ${fmtAgo(rounds)}.` : "No round published yet."} Due every 30 minutes while the keeper is up.</p>
          {recent.length > 0 && (
            <ul className="mt-4 divide-y divide-line text-[15px]">
              {recent.map((a) => (
                <li key={`${a.key}-${a.at}`} className="flex items-center justify-between gap-4 py-3">
                  <span className="min-w-0 truncate text-fg-2">
                    <span className="font-semibold text-fg">{names.get(a.key) ?? names.get(a.pool) ?? shortId(a.pool)}</span>{" "}
                    {a.kind === "assigned" ? `rated ${a.to}` : `${a.kind === "upgrade" ? "upgraded" : "downgraded"} to ${a.to}`}, {fmtAgo(a.at)}
                  </span>
                  <ExtLink href={txUrl(a.tx)} className="flex-none text-[14px] text-fg-2 underline decoration-line-2 hover:text-fg">
                    View transaction
                  </ExtLink>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card min-w-0 self-start p-6 sm:p-7">
          <h2 className="text-[22px] font-bold tracking-[-0.03em]">Contracts</h2>
          <p className="mt-1 text-[14px] text-fg-2">Stellar testnet{TESTNET.deployedAt ? `, deployed ${new Date(TESTNET.deployedAt).toUTCString().slice(5, 16)}` : ""}.</p>
          <dl className="mt-4 divide-y divide-line text-[15px]">
            {Object.entries(TESTNET.contracts)
              .filter(([name]) => !BLEND_STACK.test(name) && !/adapter|mock|Test /i.test(name))
              .map(([name, id]) => (
                <div key={name} className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-fg-2">{name}</dt>
                  <dd>
                    <ExtLink href={contractUrl(id)} className="num text-[14px] text-fg underline decoration-line-2 hover:text-brand">
                      {shortId(id)}
                    </ExtLink>
                  </dd>
                </div>
              ))}
          </dl>
        </section>
      </div>
    </div>
  );
}

function Rule({ title, body }: { title: string; body: string }) {
  return (
    <div className="card p-6 sm:p-7">
      <h3 className="text-[19px] font-bold tracking-[-0.02em]">{title}</h3>
      <p className="mt-3 leading-relaxed text-fg-2">{body}</p>
    </div>
  );
}
