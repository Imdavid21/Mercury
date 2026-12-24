import { BoardInfo } from "@/components/board-info";
import { Info } from "@/components/info";
import { ByNetwork } from "@/components/network";
import { RatingsBoard } from "@/components/ratings-board";
import { EarnVaults, type VaultCard } from "@/components/earn-vaults";
import { TIERS } from "@/lib/allocate";
import { view } from "@/lib/chain/soroban";
import { getHistory } from "@/lib/history";
import { nudgeKeeper } from "@/lib/keeper/nudge";
import { getLive } from "@/lib/live";
import { getTestnetSnapshot } from "@/lib/rater/blend";
import { GRADES } from "@/lib/rater/types";
import { TESTNET, VAULTS, deskId } from "@/lib/testnet";
import { toRow } from "@/lib/board";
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

export default async function Earn() {
  const [live, test, history] = await Promise.all([getLive().catch(soft("live markets")), getTestnetSnapshot().catch(soft("testnet snapshot")), getHistory()]);
  const pool = TESTNET.contracts["Blend pool"];
  nudgeKeeper(history.latest);
  const testPool = test?.markets.find((m) => m.id === pool) ?? null;
  const poolApy = testPool?.inputs.market.supplyApy ?? 0;
  const source = TESTNET.keeper ?? TESTNET.accounts?.deployer ?? "";
  const states = TESTNET.deployed && source ? await Promise.all(VAULTS.map((v) => vaultState(TESTNET.contracts[v.label], source, pool))) : VAULTS.map(() => null);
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
      total: s ? s.total : null,
      lentShare,
    };
  });

  return (
    <div className="mx-auto max-w-[1240px] px-4 pt-6 sm:px-8 sm:pt-10 lg:pt-14">
      <div className="flex items-center gap-4">
        <h1 className="display text-[40px] sm:text-[72px]">Earn</h1>
        <ByNetwork
          mainnet={<BoardInfo />}
          testnet={
            <Info label="How the vaults work" href="/docs/earn-and-borrow">
              Each vault lends only to markets at or above its floor. The contract checks the grade on every move, and when a market is cut below the floor anyone
              can pull the vault&apos;s funds out.
            </Info>
          }
        />
      </div>
      <div className="mt-5 lg:mt-10">
        <ByNetwork
          testnet={<EarnVaults cards={cards} desk={{ apy: deskCfg && deskUtil !== null ? (Number(deskCfg.rate_bps) / 10_000) * (Number(deskUtil) / 10_000) : null }} />}
          mainnet={live && live.markets.length ? <RatingsBoard rows={live.markets.map((m) => toRow(m, live.ready(m)))} assets={[]} /> : <p className="text-fg-2">No mainnet market answered just now.</p>}
        />
      </div>
    </div>
  );
}
