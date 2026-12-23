import Link from "next/link";
import { ExtLink } from "@/components/ext-link";
import { GradeGauge } from "@/components/grade-gauge";
import { BuildOnIt } from "@/components/home/build";
import { Findings } from "@/components/home/findings";
import { Replay } from "@/components/home/replay";
import { GradeMark } from "@/components/grade";
import { RatingsBoard } from "@/components/ratings-board";
import { PROFILES } from "@/lib/assets/profiles";
import { LTV_BPS, rateAsset } from "@/lib/assets/score";
import { displayName, toAssetRow, toRow } from "@/lib/board";
import { fmtAgo, fmtPct, fmtUsd } from "@/lib/format";
import { getHistory } from "@/lib/history";
import { TIERS } from "@/lib/allocate";
import { nudgeKeeper } from "@/lib/keeper/nudge";
import { getSnapshot, type Snapshot } from "@/lib/rater/blend";
import { GRADE_FLOOR } from "@/lib/rater/score";
import { GRADES } from "@/lib/rater/types";
import { txUrl } from "@/lib/testnet";

/** Rebuilt at most once a minute; the mainnet snapshot underneath is shared and refreshed every five. */
export const revalidate = 60;
export const metadata = { alternates: { canonical: "/" } };
/** Room for a background keeper round started by nudgeKeeper. */
export const maxDuration = 300;

export default async function Home() {
  let snap: Snapshot | null = null;
  let failure = "";
  const historyP = getHistory();
  try {
    snap = await getSnapshot();
  } catch (e) {
    failure = (e as Error).message;
  }
  const history = await historyP;
  nudgeKeeper(history.latest);
  const markets = snap?.markets ?? [];
  const byId = new Map(markets.map((m) => [m.id, m]));
  const supplied = markets.reduce((a, m) => a + m.inputs.market.suppliedUsd, 0);
  const igUsd = markets.filter((m) => m.gradeIndex >= 4).reduce((a, m) => a + m.inputs.market.suppliedUsd, 0);
  const protocols = new Set(markets.map((m) => m.inputs.protocol)).size;
  const igApy = igUsd > 0 ? markets.filter((m) => m.gradeIndex >= 4).reduce((a, m) => a + m.inputs.market.supplyApy * m.inputs.market.suppliedUsd, 0) / igUsd : null;
  const assets = PROFILES.map(rateAsset).sort((a, b) => b.gradeIndex - a.gradeIndex || b.score - a.score);

  // The board hides markets holding under $100 until asked, and the explorer draws the same set.
  const drawn = markets
    .filter((m) => m.inputs.market.suppliedUsd >= 100)
    .sort((a, b) => b.score - a.score)
    .map((m) => ({ id: m.id, name: displayName(m.inputs.poolName), grade: m.grade, gradeIndex: m.gradeIndex, score: m.score, apy: m.inputs.market.supplyApy, supplied: m.inputs.market.suppliedUsd }));
  const last = history.actions.find((a) => byId.has(a.pool));

  const best = assets.filter((a) => a.eligible)[0];

  return (
    <>
      <section className="mx-auto max-w-[1240px] px-5 pb-6 pt-10 sm:px-8 lg:pt-16">
        <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_500px]">
          <div>
            <h1 className="display max-w-[11em] text-balance text-[44px] sm:text-[64px] lg:text-[56px] xl:text-[80px]">Credit ratings for Stellar lending.</h1>
            <p className="mt-7 max-w-[34rem] text-[19px] leading-relaxed text-fg-2">
              Every USDC lending market on Stellar, graded from onchain data. Each grade is published to a contract that vaults and loans read.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <a href="#markets" className="btn btn-primary">
                See the ratings
              </a>
              <Link href="/borrow" className="btn btn-secondary">
                Try a loan on testnet
              </Link>
            </div>
          </div>
          <GradeGauge
            markets={drawn}
            vaults={Object.fromEntries(TIERS.map((t) => [GRADES.indexOf(t.floor), t.name]))}
            ltv={LTV_BPS.map((b) => b / 10_000)}
            minScore={GRADES.map((g) => GRADE_FLOOR[g])}
          />
        </div>

        {snap && (
          <dl className="card mt-14 grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x">
            {[
              { k: "USDC under rating", v: fmtUsd(supplied) },
              { k: "Markets rated", v: String(markets.length) },
              { k: "Investment grade, by value", v: `${supplied ? Math.round((igUsd / supplied) * 100) : 0}%` },
              { k: "Protocols covered", v: String(protocols) },
            ].map((x) => (
              <div key={x.k} className="px-6 py-6 sm:px-8">
                <dt className="text-[15px] text-fg-2">{x.k}</dt>
                <dd className="figure mt-3 text-[32px] leading-none text-fg">{x.v}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section id="markets" className="mx-auto max-w-[1240px] scroll-mt-24 px-5 pt-16 sm:px-8">
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <h2 className="display text-[40px] sm:text-[52px]">Ratings</h2>
          {snap && (
            <p className="text-[14px] text-fg-3">
              {snap.source === "snapshot" ? `Mainnet read ${fmtAgo(snap.readAt)}, stored with the code. No endpoint answered just now.` : `Read from mainnet ${fmtAgo(snap.readAt)}`}
            </p>
          )}
        </div>
        {failure ? (
          <div className="card p-6 text-fg-2">Mainnet could not be read just now ({failure}). The board fills on the next request.</div>
        ) : (
          <RatingsBoard rows={markets.map((m) => toRow(m))} assets={assets.map(toAssetRow)} />
        )}
        {last && (
          <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-fg-2">
            Latest change onchain:
            <Link href={`/markets/${last.pool}`} className="font-semibold text-fg hover:text-brand">
              {displayName(byId.get(last.pool)!.inputs.poolName)}
            </Link>
            {last.from && last.kind !== "assigned" ? (
              <>
                {last.kind === "upgrade" ? "upgraded from" : "downgraded from"} <GradeMark grade={last.from} /> to <GradeMark grade={last.to} />
              </>
            ) : (
              <>
                first rated <GradeMark grade={last.to} />
              </>
            )}
            {fmtAgo(last.at)},
            <ExtLink href={txUrl(last.tx)} className="underline decoration-line-2 hover:text-fg">
              transaction
            </ExtLink>
          </p>
        )}
        {snap && snap.errors.length > 0 && (
          <p className="mt-3 text-[14px] text-fg-3">
            {markets.some((m) => m.stale)
              ? `${snap.errors.length} source${snap.errors.length > 1 ? "s" : ""} did not answer this read. Their markets show the last good read, marked Stale.`
              : `${snap.errors.length} source${snap.errors.length > 1 ? "s" : ""} did not answer this read, so ${snap.errors.length > 1 ? "their markets are" : "its markets are"} missing until the next one.`}
          </p>
        )}
      </section>

      {markets.length > 0 && (
        <section className="mx-auto mt-16 max-w-[1240px] px-5 sm:px-8">
          <h2 className="display mb-6 text-[32px] sm:text-[40px]">What the last read found</h2>
          <Findings markets={markets} />
        </section>
      )}

      <section className="mx-auto mt-16 max-w-[1240px] px-5 sm:px-8">
        <h2 className="display mb-6 text-[32px] sm:text-[40px]">What a grade does</h2>
      </section>
      <section className="mx-auto grid max-w-[1240px] gap-6 px-5 sm:px-8 md:grid-cols-2">
        <div className="card flex flex-col items-start p-7 sm:p-8">
          <h3 className="text-[24px] font-bold tracking-[-0.03em]">Vaults that hold a grade floor</h3>
          <p className="figure mt-6 text-[40px] leading-none text-brand">{igApy === null ? "0.00%" : fmtPct(igApy)}</p>
          <p className="mt-3 text-fg-2">Supply APY today across markets rated BBB or better, weighted by value.</p>
          <Link href="/earn" className="btn btn-secondary btn-sm mt-7">
            Open Earn
          </Link>
        </div>
        <div className="card flex flex-col items-start p-7 sm:p-8">
          <h3 className="text-[24px] font-bold tracking-[-0.03em]">Loans sized by grade</h3>
          <p className="figure mt-6 text-[40px] leading-none text-brand">{best ? `${Math.round(best.ltv * 100)}%` : "0%"}</p>
          <p className="mt-3 text-fg-2">
            {best ? `Borrow limit against ${best.symbol}, rated ${best.grade}. A downgrade lowers it at once.` : "No collateral is accepted right now."}
          </p>
          <Link href="/borrow" className="btn btn-secondary btn-sm mt-7">
            Open Borrow
          </Link>
        </div>
      </section>

      <div className="mx-auto mt-6 flex max-w-[1240px] flex-col gap-6 px-5 sm:px-8">
        <BuildOnIt />
      </div>

      <div className="mx-auto mt-16 max-w-[1240px] px-5 sm:px-8">
        <Replay />
      </div>
    </>
  );
}
