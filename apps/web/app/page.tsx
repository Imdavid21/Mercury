import Link from "next/link";
import CountUp from "@/components/reactbits/CountUp";
import { RatingActions, type ActionRow } from "@/components/rating-actions";
import { RatingsBoard } from "@/components/ratings-board";
import { PROFILES } from "@/lib/assets/profiles";
import { rateAsset } from "@/lib/assets/score";
import { displayName, toAssetRow, toRow } from "@/lib/board";
import { fmtAgo } from "@/lib/format";
import { getHistory } from "@/lib/history";
import { nudgeKeeper } from "@/lib/keeper/nudge";
import { getSnapshot, type Snapshot } from "@/lib/rater/blend";
import { profileFor } from "@/lib/rater/protocols";
import { METHODOLOGY_VERSION } from "@/lib/rater/types";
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
  const igCount = markets.filter((m) => m.gradeIndex >= 4).length;
  const assets = PROFILES.map(rateAsset).sort((a, b) => b.gradeIndex - a.gradeIndex || b.score - a.score);

  // Keep actions for markets on the board, and show the latest grade first; if the ledger is empty, show current grades.
  const actions: ActionRow[] = history.actions
    .filter((a) => byId.has(a.pool))
    .slice(0, 6)
    .map((a) => {
      const m = byId.get(a.pool)!;
      return { ...a, name: displayName(m.inputs.poolName), protocol: m.inputs.protocol, logo: profileFor(m.inputs.protocol)?.logo ?? null };
    });

  return (
    <>
      <section className="border-b border-line bg-surface">
        <div className="mx-auto grid max-w-[1240px] items-center gap-12 px-5 pb-16 pt-14 sm:px-8 lg:grid-cols-[minmax(0,1fr)_480px] lg:pb-20 lg:pt-20">
          <div>
            <h1 className="display max-w-[14ch] text-[40px] text-fg sm:text-[64px]">Credit ratings for Stellar lending.</h1>
            <p className="mt-6 max-w-[36rem] text-[17px] leading-relaxed text-fg-2">
              Mercury grades the USDC lending markets on Stellar from onchain data, publishes each grade to a contract, and runs vaults and
              a borrowing desk that act on it.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#markets" className="btn btn-primary">
                View the ratings
              </a>
              <Link href="/methodology" className="btn btn-secondary">
                Read the methodology
              </Link>
            </div>
          </div>
          <RatingActions rows={actions} txUrl={txUrl} />
        </div>

        {snap && (
          <dl className="mx-auto grid max-w-[1240px] grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-4">
            {[
              { k: "USDC under rating", v: <CountUp to={supplied} prefix="$" format="compact" duration={1.4} /> },
              { k: "Markets rated", v: <CountUp to={markets.length} duration={1.2} /> },
              { k: "Investment grade, by value", v: <CountUp to={supplied ? Math.round((igUsd / supplied) * 100) : 0} suffix="%" duration={1.4} /> },
              { k: "Protocols covered", v: <CountUp to={protocols} duration={1.2} /> },
            ].map((x) => (
              <div key={x.k} className="bg-surface px-5 py-5 sm:px-8">
                <dd className="figure text-[28px] leading-none text-fg">{x.v}</dd>
                <dt className="mt-2 text-[13px] text-fg-3">{x.k}</dt>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section id="markets" className="mx-auto max-w-[1240px] scroll-mt-20 px-5 pt-12 sm:px-8">
        <div className="mb-5 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <h2 className="display text-[28px]">Ratings</h2>
          {snap && (
            <p className="num text-[13px] text-fg-3">
              Methodology v{METHODOLOGY_VERSION}, read from mainnet {fmtAgo(snap.readAt)}
            </p>
          )}
        </div>
        {failure ? (
          <div className="card p-6 text-fg-2">Mainnet could not be read just now ({failure}). The board fills on the next request.</div>
        ) : (
          <RatingsBoard rows={markets.filter((m) => m.inputs.market.suppliedUsd >= 100).map((m) => toRow(m, history))} assets={assets.map(toAssetRow)} />
        )}
        {snap && snap.errors.length > 0 && (
          <p className="mt-3 text-[13px] text-fg-3">
            {markets.some((m) => m.stale)
              ? `${snap.errors.length} source${snap.errors.length > 1 ? "s" : ""} did not answer this read. Their markets show the last good read, marked Stale.`
              : `${snap.errors.length} source${snap.errors.length > 1 ? "s" : ""} did not answer this read, so ${snap.errors.length > 1 ? "their markets are" : "its markets are"} missing until the next one.`}
          </p>
        )}
      </section>

      <section className="mx-auto mt-12 grid max-w-[1240px] gap-4 px-5 sm:px-8 md:grid-cols-2">
        <Link href="/earn" className="card group flex flex-col p-7 transition-shadow hover:shadow-float">
          <span className="text-[13px] font-medium text-brand">Earn</span>
          <h3 className="mt-2 text-[22px] font-semibold tracking-[-0.02em]">Vaults that only lend above a grade floor</h3>
          <p className="mt-2 text-fg-2">
            Prime, Core and Yield lend at A, BBB and BB floors. {igCount} of {markets.length} rated markets clear the BBB floor today.
          </p>
        </Link>
        <Link href="/borrow" className="card group flex flex-col p-7 transition-shadow hover:shadow-float">
          <span className="text-[13px] font-medium text-brand">Borrow</span>
          <h3 className="mt-2 text-[22px] font-semibold tracking-[-0.02em]">Credit against tokenized treasuries, sized by grade</h3>
          <p className="mt-2 text-fg-2">
            {assets
              .filter((a) => a.eligible)
              .map((a) => `${a.symbol} borrows up to ${Math.round(a.ltv * 100)}%`)
              .join(", ")}
            . A downgrade lowers the limit at once.
          </p>
        </Link>
      </section>
    </>
  );
}
