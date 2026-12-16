import Link from "next/link";
import { Orbit } from "@/components/orbit";
import { RatingsBoard } from "@/components/ratings-board";
import { toBody, toRow } from "@/lib/board";
import { findings } from "@/lib/findings";
import { StatCards } from "@/components/stat-cards";
import { fmtAgo, fmtUsd } from "@/lib/format";
import { status } from "@/lib/keeper/run";
import { getSnapshot, type Snapshot } from "@/lib/rater/blend";

export const dynamic = "force-dynamic";

const STEPS = [
  { title: "Read", body: "Every ten minutes the rater reads each pool, its oracle prices and its backstop from mainnet." },
  { title: "Publish", body: "Grades and a hash of their inputs are written to the Mercury Ratings contract on Stellar." },
  { title: "Enforce", body: "A vault accepts an allocation only when the market's onchain grade meets its floor." },
  { title: "Exit", body: "When a held market falls below the floor, anyone can pull the vault out of it." },
];

export default async function Home() {
  let snap: Snapshot | null = null;
  let failure = "";
  try {
    snap = await getSnapshot();
  } catch (e) {
    failure = (e as Error).message;
  }
  const markets = snap?.markets ?? [];
  const supplied = markets.reduce((a, m) => a + m.inputs.market.suppliedUsd, 0);
  const ig = markets.filter((m) => m.gradeIndex >= 4).length;
  const igUsd = markets.filter((m) => m.gradeIndex >= 4).reduce((a, m) => a + m.inputs.market.suppliedUsd, 0);
  const apys = markets.map((m) => m.inputs.market.supplyApy).sort((a, b) => a - b);
  const median = apys.length ? apys[Math.floor(apys.length / 2)] : 0;
  const notes = findings(markets);
  const keeper = status();
  const last = keeper.lastRun;

  return (
    <>
      <section className="glow relative -mt-16 overflow-hidden pt-16">
        <div className="mx-auto grid max-w-[1180px] items-center gap-10 px-6 pb-16 pt-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:pb-20 lg:pt-20">
          <div>
            <h1 className="display text-[46px] sm:text-[84px]">Lend where the grade holds.</h1>
            <p className="mt-6 max-w-[34rem] text-[17px] leading-relaxed text-fg-2">
              Mercury rates every USDC lending market on Stellar from onchain data, publishes the grades to the chain,
              and runs vaults that refuse any market below their floor.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <a href="#board" className="btn btn-primary">
                See the ratings
              </a>
              <Link href="/vaults" className="btn btn-secondary">
                Open a vault
              </Link>
            </div>
            {snap ? (
              <p className="mt-10 max-w-[34rem] text-[15px] leading-relaxed text-fg-2">
                <b className="font-medium text-fg">{markets.length}</b> mainnet markets rated, holding{" "}
                <b className="font-medium text-fg">{fmtUsd(supplied)}</b> of USDC.{" "}
                <b className="font-medium text-fg">{ig}</b> grade BBB or above. Read {fmtAgo(snap.readAt)}.
              </p>
            ) : (
              <p className="mt-10 text-sm text-fg-2">Mainnet data is loading.</p>
            )}
          </div>
          <Orbit bodies={markets.map(toBody)} />
        </div>
      </section>

      {snap && (
        <section className="mx-auto max-w-[1180px] px-6 pt-14">
          <StatCards
            items={[
              { label: "Markets rated", value: markets.length, format: "int", note: "Blend v2, v2.1, Templar Precept" },
              { label: "USDC supplied", value: supplied, format: "usd", note: "Across every rated market" },
              { label: "Rated BBB or above", value: supplied ? igUsd / supplied : 0, format: "pct", note: `${ig} of ${markets.length} markets` },
              { label: "Median supply APY", value: median, format: "pct2", note: "Before any vault fee" },
            ]}
          />
          {notes.length > 0 && (
            <div className="mt-14">
              <h2 className="display text-[32px] leading-tight">What the board shows today</h2>
              <div className="mt-5 grid gap-3.5 sm:grid-cols-2">
                {notes.map((n) => (
                  <div key={n.headline} className="card p-6">
                    <h3 className="text-[17px] font-semibold leading-snug text-fg">{n.headline}</h3>
                    <p className="mt-1.5 text-[14.5px] leading-relaxed text-fg-2">{n.body}</p>
                    {n.href && (
                      <Link href={n.href} className="mt-3 inline-block text-[14px] font-semibold text-brand-soft hover:underline">
                        Open the market
                      </Link>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      <section className="mx-auto max-w-[1180px] px-6 pt-14">
        <Link href="/desk" className="card group grid items-center gap-6 p-8 transition-colors hover:bg-raised sm:grid-cols-[1fr_auto]">
          <div>
            <h2 className="display text-[30px] leading-tight text-fg">$3B of tokenized treasuries sit on Stellar. About $2M works as collateral.</h2>
            <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-fg-2">
              The collateral desk grades USDY, deJAAA, CETES and BENJI, and lends USDC against them up to a limit their grade sets.
            </p>
          </div>
          <span className="justify-self-start rounded-full bg-brand px-5 py-2.5 text-[14px] font-medium text-fg group-hover:bg-brand-soft sm:justify-self-end">
            Open the desk
          </span>
        </Link>
      </section>

      <section id="board" className="mx-auto max-w-[1180px] scroll-mt-24 px-6 pt-16">
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="display text-[40px] leading-tight">Rating board</h2>
            <p className="mt-1 max-w-xl text-fg-2">
              Every USDC supply market on Blend v2, Blend v2.1 and Templar Precept. Sort by any column, or open a market for its full report.
            </p>
          </div>
          {snap && <p className="num text-sm text-fg-3">Read from mainnet {fmtAgo(snap.readAt)}</p>}
        </div>
        {failure ? (
          <div className="card p-6 text-fg-2">
            Mainnet could not be read just now ({failure}). The board fills on the next request.
          </div>
        ) : (
          <RatingsBoard rows={markets.map(toRow)} />
        )}
        {snap && snap.errors.length > 0 && (
          <p className="mt-3 text-sm text-fg-3">
            {snap.errors.length} source{snap.errors.length > 1 ? "s" : ""} did not answer this round. Their last good
            grades are shown where available.
          </p>
        )}
      </section>

      <section className="mx-auto mt-24 max-w-[1180px] px-6">
        <div className="card px-7 py-10 sm:px-10">
          <h2 className="display max-w-2xl text-[36px] leading-tight">How a grade becomes a rule</h2>
          <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="border-t border-line pt-5">
                <span className="figure text-[15px] text-fg-3">{i + 1}</span>
                <h3 className="mt-2 text-[17px] font-medium text-fg">{s.title}</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-fg-2">{s.body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-10 border-t border-line pt-5 text-sm text-fg-2">
            {last && !last.skipped && !last.error
              ? `Last keeper round ${fmtAgo(Math.floor(last.at / 1000))}: published ${last.published.length} grades and made ${last.actions.length} onchain calls.`
              : keeper.handedOver
                ? "The keeper runs every 30 minutes."
                : "The keeper starts once its testnet key is set."}{" "}
            <Link href="/vaults" className="text-fg underline decoration-white/30 hover:decoration-white">
              See the vaults
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
