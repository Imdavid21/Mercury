import Link from "next/link";
import { FloorScale, type ScaleDot } from "@/components/floor-scale";
import { GradeLetter } from "@/components/grade";
import { VaultDesk } from "@/components/vault-desk";
import { TIERS } from "@/lib/allocate";
import { view } from "@/lib/chain/soroban";
import { fmtAgo, fmtPct, shortId } from "@/lib/format";
import { status } from "@/lib/keeper/run";
import { getSnapshot, getTestnetSnapshot } from "@/lib/rater/blend";
import { GRADES } from "@/lib/rater/types";
import { TESTNET, VAULTS, contractUrl, txUrl } from "@/lib/testnet";

export const dynamic = "force-dynamic";
export const metadata = { title: "Vaults" };

interface VaultState {
  total: number;
  inPool: number;
  idle: number;
}

async function vaultState(id: string, source: string, pool: string): Promise<VaultState | null> {
  try {
    const [total, allocations] = await Promise.all([
      view<bigint>(id, "total_assets", [], source),
      view<{ market: string; amount: bigint }[]>(id, "allocations", [], source),
    ]);
    const inPool = Number(allocations.find((a) => a.market === pool)?.amount ?? 0n) / 1e7;
    const t = Number(total) / 1e7;
    return { total: t, inPool, idle: t - inPool };
  } catch {
    return null;
  }
}

const money = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });

export default async function Vaults() {
  const [main, test] = await Promise.all([getSnapshot().catch(() => null), getTestnetSnapshot().catch(() => null)]);
  const pool = TESTNET.contracts["Blend pool"];
  const testPool = test?.markets.find((m) => m.id === pool) ?? null;
  const source = TESTNET.keeper ?? TESTNET.accounts?.deployer ?? "";
  const states = TESTNET.deployed && source
    ? await Promise.all(VAULTS.map((v) => vaultState(TESTNET.contracts[v.label], source, pool)))
    : VAULTS.map(() => null);
  const keeper = status();
  const run = keeper.lastRun;

  const dots: ScaleDot[] = [
    ...(main?.markets ?? []).map((m) => ({ id: m.id, name: m.inputs.poolName, grade: m.grade })),
    ...(testPool ? [{ id: testPool.id, name: "Mercury testnet pool", grade: testPool.grade, testnet: true }] : []),
  ];

  return (
    <>
      <section className="night cover-sky -mt-16 pt-16">
        <div className="mx-auto max-w-[1180px] px-6 pb-14 pt-14">
          <h1 className="display max-w-3xl text-[48px] leading-[1.04] text-white sm:text-[68px]">
            Three vaults. None will lend below its floor.
          </h1>
          <p className="mt-6 max-w-[40rem] text-[17px] leading-relaxed text-lilac">
            Each vault holds USDC and lends it only to markets graded at or above its floor. The vault contract checks the
            onchain grade before every move, so the keeper cannot place funds below it, and anyone can pull a vault out of a
            downgraded market.
          </p>
          <div className="mt-12 overflow-x-auto rounded-[22px] border border-night-rule bg-night-2/50 px-4 py-6 sm:px-8">
            <div className="min-w-[760px]">
              <FloorScale dots={dots} />
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1180px] px-6 pt-16">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_440px]">
          <div className="min-w-0">
            <h2 className="display text-[36px] leading-tight">On testnet now</h2>
            <p className="mt-1 max-w-xl text-ink-2">
              Live figures from the testnet contracts. The vaults lend into a Blend pool that Mercury grades with the same
              methodology as mainnet.
            </p>

            <div className="mt-8 divide-y divide-rule border-y border-rule">
              {VAULTS.map((v, i) => {
                const tier = TIERS.find((t) => t.name === v.name)!;
                const s = states[i];
                const share = s && s.total > 0 ? s.inPool / s.total : 0;
                const eligible = testPool ? testPool.gradeIndex >= GRADES.indexOf(tier.floor) : false;
                return (
                  <div key={v.key} className="grid gap-6 py-7 sm:grid-cols-[160px_1fr]">
                    <div>
                      <h3 className="display text-[30px] leading-none">{v.name}</h3>
                      <p className="mt-2 text-sm text-slate">
                        Floor <GradeLetter grade={tier.floor} size={17} />
                      </p>
                    </div>
                    <div>
                      <dl className="num grid grid-cols-3 gap-4">
                        <Figure k="Total assets" v={s ? `${money(s.total)} USDC` : "n/a"} />
                        <Figure k="In the pool" v={s ? `${money(s.inPool)} USDC` : "n/a"} />
                        <Figure k="Idle buffer" v={s ? `${money(s.idle)} USDC` : "n/a"} />
                      </dl>
                      <div className="mt-4 h-2 overflow-hidden rounded-full bg-paper-2" aria-hidden="true">
                        <div className="h-full rounded-full bg-indigo" style={{ width: `${share * 100}%` }} />
                      </div>
                      <p className="mt-3 text-sm text-ink-2">
                        Caps: {fmtPct(tier.maxMarketBps / 10_000, 0)} of the vault in one market,{" "}
                        {fmtPct(tier.maxShareBps / 10_000, 0)} of any market&apos;s supply, {fmtPct(tier.bufferBps / 10_000, 0)} kept idle.{" "}
                        {testPool &&
                          (eligible ? (
                            <span>The testnet pool is {testPool.grade}, so it qualifies.</span>
                          ) : (
                            <span className="text-weak">The testnet pool is {testPool.grade}, below the floor, so the vault stays out.</span>
                          ))}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {testPool && (
              <p className="mt-6 text-sm text-ink-2">
                <Link href={`/markets/${testPool.id}`} className="text-indigo underline decoration-indigo/30 hover:decoration-indigo">
                  See how the testnet pool is graded
                </Link>
              </p>
            )}
          </div>

          <div className="lg:sticky lg:top-24 lg:self-start">
            <VaultDesk />
          </div>
        </div>
      </section>

      <section className="mx-auto mt-20 max-w-[1180px] px-6">
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <h2 className="display text-[30px] leading-tight">Keeper log</h2>
            {run && !run.skipped && !run.error ? (
              <>
                <p className="mt-1 text-sm text-slate">Last round {fmtAgo(Math.floor(run.at / 1000))}. The keeper runs every 30 minutes.</p>
                <ul className="mt-5 divide-y divide-rule border-y border-rule text-sm">
                  {run.actions.map((a) => (
                    <li key={a.hash} className="flex items-center justify-between gap-4 py-2.5">
                      <span className="text-ink-2">{a.label}</span>
                      <a href={txUrl(a.hash)} className="font-mono text-xs text-indigo hover:underline">
                        {shortId(a.hash)}
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="mt-3 text-ink-2">
                {keeper.handedOver
                  ? "No round has run on this server yet. The next scheduled round will appear here."
                  : "The keeper starts as soon as its testnet key is set and the contracts are handed to it."}
              </p>
            )}
          </div>

          <div>
            <h2 className="display text-[30px] leading-tight">Contracts</h2>
            <p className="mt-1 text-sm text-slate">
              Stellar testnet{TESTNET.deployedAt ? `, deployed ${new Date(TESTNET.deployedAt).toUTCString().slice(5, 22)} UTC` : ""}.
            </p>
            <ContractList entries={Object.entries(TESTNET.contracts).filter(([n]) => !BLEND_STACK.test(n))} />
            <details className="group mt-6">
              <summary className="cursor-pointer list-none text-sm text-indigo hover:underline">
                <span className="group-open:hidden">Show the Blend test stack the workflow deploys</span>
                <span className="hidden group-open:inline">Hide the Blend test stack</span>
              </summary>
              <ContractList entries={Object.entries(TESTNET.contracts).filter(([n]) => BLEND_STACK.test(n))} />
            </details>
          </div>
        </div>
      </section>
    </>
  );
}

const BLEND_STACK = /BLND|emitter|Comet|backstop|factory|Pool oracle|^Blend pool$/;

function ContractList({ entries }: { entries: [string, string][] }) {
  return (
    <dl className="mt-5 divide-y divide-rule border-y border-rule text-sm">
      {entries.map(([name, id]) => (
        <div key={name} className="flex items-center justify-between gap-4 py-2.5">
          <dt className="text-ink-2">{name}</dt>
          <dd>
            <a href={contractUrl(id)} className="font-mono text-xs text-indigo hover:underline">
              {shortId(id)}
            </a>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Figure({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-xs text-slate">{k}</dt>
      <dd className="serif-figure mt-1 text-[22px] leading-none text-ink">{v}</dd>
    </div>
  );
}
