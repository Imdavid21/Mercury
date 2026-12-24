import Link from "next/link";
import { ExtLink } from "@/components/ext-link";
import { BuildOnIt } from "@/components/home/build";
import { MercuryHero } from "@/components/home/mercury-hero";
import { Findings } from "@/components/home/findings";
import { GradeMark } from "@/components/grade";
import { RatingsBoard } from "@/components/ratings-board";
import { PROFILES } from "@/lib/assets/profiles";
import { rateAsset } from "@/lib/assets/score";
import { displayName, toAssetRow, toRow } from "@/lib/board";
import { fmtAgo, fmtPct, fmtUsd } from "@/lib/format";
import { getHistory } from "@/lib/history";
import { getLive } from "@/lib/live";
import { nudgeKeeper } from "@/lib/keeper/nudge";
import { txUrl } from "@/lib/testnet";

/** Rebuilt at most once a minute; the mainnet snapshot underneath is shared and refreshed every five. */
export const revalidate = 60;
export const metadata = { alternates: { canonical: "/" } };
/** Room for a background keeper round started by nudgeKeeper. */
export const maxDuration = 300;

export default async function Home() {
  let live: Awaited<ReturnType<typeof getLive>> | null = null;
  let failure = "";
  const historyP = getHistory();
  try {
    live = await getLive();
  } catch (e) {
    failure = (e as Error).message;
  }
  const history = await historyP;
  nudgeKeeper(history.latest);
  const snap = live?.snap ?? null;
  // Only markets a deposit reaches right now.
  const markets = live?.markets ?? [];
  const byId = new Map(markets.map((m) => [m.id, m]));
  const supplied = markets.reduce((a, m) => a + m.inputs.market.suppliedUsd, 0);
  const igUsd = markets.filter((m) => m.gradeIndex >= 4).reduce((a, m) => a + m.inputs.market.suppliedUsd, 0);
  const igApy = igUsd > 0 ? markets.filter((m) => m.gradeIndex >= 4).reduce((a, m) => a + m.inputs.market.supplyApy * m.inputs.market.suppliedUsd, 0) / igUsd : null;
  const assets = PROFILES.map(rateAsset).sort((a, b) => b.gradeIndex - a.gradeIndex || b.score - a.score);

  const last = history.actions.find((a) => byId.has(a.pool));

  const best = assets.filter((a) => a.eligible)[0];

  return (
    <>
      <section className="relative isolate -mt-[76px] flex min-h-[min(100svh,960px)] flex-col justify-end overflow-hidden" aria-label="Mercury">
        <div className="absolute inset-0 -z-10">
          <MercuryHero />
          <div className="absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-black via-black/70 to-transparent lg:h-1/3 lg:via-black/20" />
        </div>
        <div className="mx-auto w-full max-w-[1240px] px-5 pb-28 pt-[44svh] sm:px-8 md:pb-14 lg:pb-24 lg:pt-40">
          <h1 className="display text-[60px] leading-[0.92] sm:text-[96px] lg:text-[128px]">
            Money,
            <br />
            made liquid.
          </h1>
          <div className="mt-9 flex flex-wrap gap-3">
            <a href="#markets" className="btn btn-primary">
              Open live markets
            </a>
            <Link href="/borrow" className="btn btn-secondary">
              Borrow
            </Link>
          </div>
        </div>
      </section>

      {markets.length > 0 && (
        <dl className="mx-auto grid max-w-[1240px] grid-cols-2 gap-y-8 px-5 pt-10 sm:grid-cols-4 sm:px-8">
          {[
            { k: live?.routes ? "Live markets" : "Open markets", v: String(markets.length) },
            { k: "USDC supplied in them", v: fmtUsd(supplied) },
            { k: "Best supply APY", v: fmtPct(Math.max(...markets.map((m) => m.inputs.market.supplyApy))) },
            { k: "Withdrawable now", v: fmtUsd(markets.reduce((a, m) => a + Math.max(0, m.inputs.market.suppliedUsd - m.inputs.market.borrowedUsd), 0)) },
          ].map((x) => (
            <div key={x.k}>
              <dt className="text-[15px] text-fg-2">{x.k}</dt>
              <dd className="figure mt-3 text-[32px] leading-none text-fg">{x.v}</dd>
            </div>
          ))}
        </dl>
      )}

      <section id="markets" className="mx-auto max-w-[1240px] scroll-mt-24 px-5 pt-16 sm:px-8">
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <h2 className="display text-[40px] sm:text-[52px]">{live?.routes ? "Live markets" : "Open markets"}</h2>
          {snap && (
            <p className="text-[14px] text-fg-3">
              {!live?.routes
                ? `Mainnet did not answer just now. This read is from ${fmtAgo(snap.readAt)}, so deposits are switched off.`
                : `Read from mainnet ${fmtAgo(snap.readAt)}. Each one took a simulated USDC deposit ${fmtAgo(live.routes.at)}.`}
            </p>
          )}
        </div>
        {failure ? (
          <div className="card p-6 text-fg-2">Mainnet could not be read just now ({failure}). The board fills on the next request.</div>
        ) : (
          <RatingsBoard rows={markets.map((m) => toRow(m, live?.ready(m)))} assets={assets.filter((a) => a.eligible).map(toAssetRow)} />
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
        {snap && snap.markets.length > markets.length && (
          <p className="mt-4 text-[14px] text-fg-3">
            Mercury also rates {snap.markets.length - markets.length} markets that are not taking deposits. They are in the{" "}
            <Link href="/api/markets" prefetch={false} className="underline decoration-line-2 hover:text-fg">
              data API
            </Link>
            .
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
          <p className="mt-3 text-fg-2">Mainnet supply APY today across live markets rated BBB or better. The vaults themselves run on testnet.</p>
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
    </>
  );
}
