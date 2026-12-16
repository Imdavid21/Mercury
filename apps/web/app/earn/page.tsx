import Link from "next/link";
import { GradeMark } from "@/components/grade";
import { VaultDesk } from "@/components/vault-desk";
import { TIERS } from "@/lib/allocate";
import { view } from "@/lib/chain/soroban";
import { fmtAgo, fmtPct, fmtUsd, shortId } from "@/lib/format";
import { status } from "@/lib/keeper/run";
import { getSnapshot, getTestnetSnapshot } from "@/lib/rater/blend";
import { GRADES } from "@/lib/rater/types";
import { TESTNET, VAULTS, contractUrl, txUrl } from "@/lib/testnet";

export const dynamic = "force-dynamic";
export const metadata = { title: "Earn" };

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

const money = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });
const BLEND_STACK = /BLND|emitter|Comet|backstop|factory|Pool oracle|^Blend pool$/;

export default async function Earn() {
  const [main, test] = await Promise.all([getSnapshot().catch(() => null), getTestnetSnapshot().catch(() => null)]);
  const pool = TESTNET.contracts["Blend pool"];
  const testPool = test?.markets.find((m) => m.id === pool) ?? null;
  const source = TESTNET.keeper ?? TESTNET.accounts?.deployer ?? "";
  const states = TESTNET.deployed && source ? await Promise.all(VAULTS.map((v) => vaultState(TESTNET.contracts[v.label], source, pool))) : VAULTS.map(() => null);
  const keeper = status();
  const run = keeper.lastRun;
  const mainnet = main?.markets ?? [];

  return (
    <div className="mx-auto max-w-[1240px] px-5 pt-12 sm:px-8">
      <h1 className="display text-[40px] sm:text-[52px]">Earn</h1>
      <p className="mt-3 max-w-[40rem] text-[17px] text-fg-2">
        Three USDC vaults, each with a grade floor. The vault contract reads the onchain grade before every allocation, so funds cannot go
        below the floor, and anyone can pull a vault out of a market that is downgraded.
      </p>

      <div className="mt-10 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="flex flex-col gap-4">
          {VAULTS.map((v, i) => {
            const tier = TIERS.find((t) => t.name === v.name)!;
            const floor = GRADES.indexOf(tier.floor);
            const eligible = mainnet.filter((m) => m.gradeIndex >= floor);
            const eligibleUsd = eligible.reduce((a, m) => a + m.inputs.market.suppliedUsd, 0);
            const s = states[i];
            const inTest = testPool ? testPool.gradeIndex >= floor : false;
            return (
              <section key={v.key} className="card p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <h2 className="text-[22px] font-semibold tracking-[-0.02em]">{v.name}</h2>
                    <span className="flex items-center gap-1.5 text-[13.5px] text-fg-2">
                      Floor <GradeMark grade={tier.floor} />
                    </span>
                  </div>
                  <span className={`chip ${inTest ? "!bg-[#e6f4ee] !text-good" : ""}`}>{inTest ? "Lending on testnet" : "Holding cash on testnet"}</span>
                </div>
                <dl className="mt-5 grid grid-cols-2 gap-5 sm:grid-cols-4">
                  <Fig k="Mainnet markets it admits" v={`${eligible.length} of ${mainnet.length}`} />
                  <Fig k="Their USDC supply" v={fmtUsd(eligibleUsd)} />
                  <Fig k="Vault assets, testnet" v={s ? `${money(s.total)} USDC` : "n/a"} />
                  <Fig k="Lent out" v={s && s.total > 0 ? fmtPct(s.inPool / s.total, 0) : "0%"} />
                </dl>
                <p className="mt-4 text-[13.5px] text-fg-3">
                  At most {fmtPct(tier.maxMarketBps / 10_000, 0)} in one market and {fmtPct(tier.maxShareBps / 10_000, 0)} of any market&apos;s
                  supply; {fmtPct(tier.bufferBps / 10_000, 0)} kept liquid.
                </p>
              </section>
            );
          })}
          {testPool && (
            <p className="text-[14px] text-fg-2">
              On testnet the vaults lend into one Blend pool, graded{" "}
              <Link href={`/markets/${testPool.id}`} className="font-medium text-brand hover:underline">
                {testPool.grade} with the same methodology
              </Link>
              .
            </p>
          )}
        </div>
        <div className="lg:sticky lg:top-24">
          <VaultDesk />
        </div>
      </div>

      <div className="mt-14 grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="text-[18px] font-semibold">Keeper log</h2>
          {run && !run.skipped && !run.error ? (
            <>
              <p className="mt-1 text-[13.5px] text-fg-3">Last round {fmtAgo(Math.floor(run.at / 1000))}. Runs every 30 minutes.</p>
              <ul className="card mt-4 divide-y divide-line text-[14px]">
                {run.actions.slice(0, 8).map((a) => (
                  <li key={a.hash} className="flex items-center justify-between gap-4 px-4 py-2.5">
                    <span className="text-fg-2">{a.label}</span>
                    <a href={txUrl(a.hash)} className="num text-[13px] text-brand hover:underline">
                      {shortId(a.hash)}
                    </a>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-2 text-[14px] text-fg-2">
              {keeper.handedOver ? "The keeper runs every 30 minutes; the next round appears here." : "The keeper starts once the contracts are handed to it."}
            </p>
          )}
        </section>
        <section>
          <h2 className="text-[18px] font-semibold">Contracts</h2>
          <p className="mt-1 text-[13.5px] text-fg-3">Stellar testnet{TESTNET.deployedAt ? `, deployed ${new Date(TESTNET.deployedAt).toUTCString().slice(5, 22)} UTC` : ""}.</p>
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
                      <a href={contractUrl(id)} className="num text-[13px] text-brand hover:underline">
                        {shortId(id)}
                      </a>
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

function Fig({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-[12.5px] text-fg-3">{k}</dt>
      <dd className="figure mt-1 text-[19px] leading-tight text-fg">{v}</dd>
    </div>
  );
}
