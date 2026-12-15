import Link from "next/link";
import { GradeMark } from "@/components/grade";
import { Mark } from "@/components/mark";
import { plan, TIERS } from "@/lib/allocate";
import { fmtPct, fmtUsd, shortId } from "@/lib/format";
import { getSnapshot } from "@/lib/rater/blend";
import deployments from "@/lib/deployments.testnet.json";

export const dynamic = "force-dynamic";
export const metadata = { title: "Vaults" };

const MODEL_SIZE = 1_000_000;

type Deployments = {
  deployed: boolean;
  contracts: Record<string, string>;
  transactions: { label: string; hash: string }[];
};

export default async function Vaults() {
  const d = deployments as Deployments;
  let markets: Awaited<ReturnType<typeof getSnapshot>>["markets"] = [];
  try {
    markets = (await getSnapshot()).markets;
  } catch {
    markets = [];
  }
  const plans = TIERS.map((t) => plan(t, markets, MODEL_SIZE));

  return (
    <div className="mx-auto max-w-6xl px-5 pt-12">
      <h1 className="font-serif text-[44px] font-normal leading-tight tracking-[-0.01em] sm:text-[56px]">
        Three vaults, three floors.
      </h1>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-soft">
        Each vault holds USDC and lends it only to markets graded at or above its floor. The floor is enforced by the
        vault contract, so the keeper that moves money cannot go below it. If a market is downgraded, anyone can pull
        the vault out of it.
      </p>

      <div className="mt-12 grid gap-6 lg:grid-cols-3">
        {plans.map((p) => (
          <div key={p.tier.key} className="flex flex-col overflow-hidden rounded-[18px] border border-line bg-panel">
            <div className="tile-sky px-6 pb-6 pt-6">
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo">
                  <Mark className="h-6 w-6" color="#ffffff" strokeWidth={2.4} />
                </span>
                <span className="font-mono text-xs text-lilac">{p.tier.symbol}</span>
              </div>
              <h2 className="mt-5 font-serif text-[32px] font-normal text-white">{p.tier.name}</h2>
              <div className="mt-1 text-sm text-lilac">
                Floor <span className="font-mono font-semibold text-white">{p.tier.floor}</span>
              </div>
            </div>
            <div className="flex flex-1 flex-col gap-5 p-6">
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <Spec k="Max in one market" v={fmtPct(p.tier.maxMarketBps / 10_000, 0)} />
                <Spec k="Max share of a market" v={fmtPct(p.tier.maxShareBps / 10_000, 0)} />
                <Spec k="Idle buffer" v={fmtPct(p.tier.bufferBps / 10_000, 0)} />
                <Spec k="Rating max age" v={`${p.tier.maxRatingAgeHours}h`} />
              </dl>
              <div className="border-t border-line pt-5">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-medium">Model allocation today</h3>
                  <span className="num font-serif text-2xl">{fmtPct(p.blendedApy)}</span>
                </div>
                <p className="mt-1 text-xs text-faint">
                  {fmtUsd(MODEL_SIZE)} placed by the keeper rule against live mainnet grades
                </p>
                {p.slices.length === 0 ? (
                  <p className="mt-4 text-sm text-soft">No market meets this floor right now. The vault would stay idle.</p>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {p.slices.map((s) => (
                      <li key={s.market.id} className="text-sm">
                        <div className="flex items-center justify-between gap-3">
                          <Link href={`/markets/${s.market.id}`} className="truncate text-soft hover:text-ink">
                            {s.market.inputs.poolName}
                          </Link>
                          <span className="flex shrink-0 items-center gap-3">
                            <GradeMark grade={s.market.grade} />
                            <span className="num w-12 text-right text-soft">{fmtPct(s.share, 0)}</span>
                          </span>
                        </div>
                        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line">
                          <div className="h-full rounded-full bg-indigo" style={{ width: `${s.share * 100}%` }} />
                        </div>
                      </li>
                    ))}
                    <li className="flex justify-between pt-1 text-xs text-faint">
                      <span>Idle</span>
                      <span className="num">{fmtPct(p.idle / MODEL_SIZE, 0)}</span>
                    </li>
                  </ul>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      <section className="mt-16 rounded-[18px] bg-cream p-8 text-ink-navy">
        <h2 className="font-serif text-[30px] font-normal tracking-[-0.01em]">Contracts on testnet</h2>
        {d.deployed ? (
          <>
            <dl className="mt-6 grid gap-3 sm:grid-cols-2">
              {Object.entries(d.contracts).map(([name, id]) => (
                <div key={name} className="flex items-center justify-between rounded-xl bg-white px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
                  <dt className="text-sm text-slate">{name}</dt>
                  <dd>
                    <a className="font-mono text-xs text-indigo-link hover:text-ink-navy" href={`https://stellar.expert/explorer/testnet/contract/${id}`}>
                      {shortId(id)}
                    </a>
                  </dd>
                </div>
              ))}
            </dl>
            {d.transactions.length > 0 && (
              <ul className="mt-6 space-y-1 font-mono text-xs text-slate">
                {d.transactions.map((t) => (
                  <li key={t.hash}>
                    {t.label}:{" "}
                    <a className="text-indigo-link hover:text-ink-navy" href={`https://stellar.expert/explorer/testnet/tx/${t.hash}`}>
                      {shortId(t.hash)}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="mt-3 max-w-2xl text-slate">
            The vault, ratings registry, Price Guard and Blend adapter contracts are built and tested. Their testnet
            addresses appear here once the deploy workflow has run.
          </p>
        )}
      </section>
    </div>
  );
}

function Spec({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-xl border border-line px-3 py-2.5">
      <dt className="text-xs text-faint">{k}</dt>
      <dd className="num mt-0.5 font-mono text-sm text-ink">{v}</dd>
    </div>
  );
}
