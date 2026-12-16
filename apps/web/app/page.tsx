import Link from "next/link";
import CountUp from "@/components/reactbits/CountUp";
import { GradeTicker } from "@/components/grade-ticker";
import { RatingActions, type ActionRow } from "@/components/rating-actions";
import { RatingsBoard } from "@/components/ratings-board";
import { PROFILES } from "@/lib/assets/profiles";
import { rateAsset } from "@/lib/assets/score";
import { toAssetRow, toRow } from "@/lib/board";
import { fmtAgo } from "@/lib/format";
import { getHistory } from "@/lib/history";
import { getSnapshot, type Snapshot } from "@/lib/rater/blend";
import { profileFor } from "@/lib/rater/protocols";
import { METHODOLOGY_VERSION } from "@/lib/rater/types";
import { txUrl } from "@/lib/testnet";

export const dynamic = "force-dynamic";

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
  const markets = snap?.markets ?? [];
  const byId = new Map(markets.map((m) => [m.id, m]));
  const supplied = markets.reduce((a, m) => a + m.inputs.market.suppliedUsd, 0);
  const igUsd = markets.filter((m) => m.gradeIndex >= 4).reduce((a, m) => a + m.inputs.market.suppliedUsd, 0);
  const protocols = new Set(markets.map((m) => m.inputs.protocol)).size;
  const assets = PROFILES.map(rateAsset).sort((a, b) => b.gradeIndex - a.gradeIndex || b.score - a.score);

  // Keep actions for markets on the board, and show the latest grade first; if the ledger is empty, show current grades.
  const actions: ActionRow[] = history.actions
    .filter((a) => byId.has(a.pool))
    .slice(0, 6)
    .map((a) => {
      const m = byId.get(a.pool)!;
      return { ...a, name: m.inputs.poolName, protocol: m.inputs.protocol, logo: profileFor(m.inputs.protocol)?.logo ?? null };
    });

  return (
    <>
      <section className="relative">
        <div className="grid-bg pointer-events-none absolute inset-0 -top-16" aria-hidden />
        <div className="relative mx-auto grid max-w-[1240px] items-center gap-12 px-5 pb-14 pt-16 sm:px-8 lg:grid-cols-[minmax(0,1fr)_470px] lg:pb-20 lg:pt-24">
          <div>
            <span className="chip !bg-brand-tint !text-brand-soft">
              <i className="live-dot h-[6px] w-[6px] rounded-full bg-good" />
              {markets.length} Stellar lending markets, graded onchain
            </span>
            <h1 className="display metal mt-6 max-w-[13ch] text-[50px] sm:text-[78px]">Credit ratings for Stellar lending.</h1>
            <p className="mt-6 max-w-[34rem] text-[18px] leading-relaxed text-fg-2">
              Every USDC market graded from onchain data, published to a contract, and enforced by vaults and a borrowing desk that act on it.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <a href="#markets" className="btn btn-primary">
                View the ratings
              </a>
              <Link href="/earn" className="btn btn-secondary">
                Earn with a grade floor
              </Link>
            </div>
          </div>
          <RatingActions rows={actions} txUrl={txUrl} />
        </div>

        <GradeTicker
          items={markets.map((m) => {
            const s = history.series[m.id] ?? [];
            return { id: m.id, name: m.inputs.poolName, grade: m.grade, score: m.score, delta: s.length > 1 ? s[s.length - 1].score - s[s.length - 2].score : null };
          })}
        />

        {snap && (
          <dl className="mx-auto grid max-w-[1240px] grid-cols-2 px-5 sm:grid-cols-4 sm:px-8">
            {[
              { k: "USDC under rating", v: <CountUp to={supplied} prefix="$" format="compact" duration={1.4} /> },
              { k: "Markets rated", v: <CountUp to={markets.length} duration={1.2} /> },
              { k: "Investment grade, by value", v: <CountUp to={supplied ? Math.round((igUsd / supplied) * 100) : 0} suffix="%" duration={1.4} /> },
              { k: "Protocols covered", v: <CountUp to={protocols} duration={1.2} /> },
            ].map((x, i) => (
              <div key={x.k} className={`py-7 ${i ? "sm:border-l sm:border-line sm:pl-8" : ""}`}>
                <dd className="figure text-[34px] leading-none tracking-[-0.03em] text-fg">{x.v}</dd>
                <dt className="mt-2.5 text-[13px] text-fg-3">{x.k}</dt>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section id="markets" className="mx-auto max-w-[1240px] scroll-mt-20 px-5 pt-8 sm:px-8">
        <div className="mb-5 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <h2 className="display text-[36px]">Ratings</h2>
          {snap && (
            <p className="num text-[13px] text-fg-3">
              Methodology v{METHODOLOGY_VERSION} · read from mainnet {fmtAgo(snap.readAt)}
            </p>
          )}
        </div>
        {failure ? (
          <div className="card p-6 text-fg-2">Mainnet could not be read just now ({failure}). The board fills on the next request.</div>
        ) : (
          <RatingsBoard rows={markets.map((m) => toRow(m, history))} assets={assets.map(toAssetRow)} />
        )}
        {snap && snap.errors.length > 0 && (
          <p className="mt-3 text-[13px] text-fg-3">
            {snap.errors.length} source{snap.errors.length > 1 ? "s" : ""} did not answer this round; their last good grades are shown where
            available.
          </p>
        )}
      </section>

      <section className="mx-auto mt-12 grid max-w-[1240px] gap-4 px-5 sm:px-8 md:grid-cols-2">
        <Link href="/earn" className="card group flex flex-col p-7 transition-shadow hover:shadow-[0_0_0_1px_rgb(110_139_255/0.45),0_20px_60px_-20px_rgb(110_139_255/0.45)]">
          <span className="text-[13px] font-medium text-brand-soft">Earn</span>
          <h3 className="mt-2 text-[22px] font-semibold tracking-[-0.02em]">Vaults that only lend above a grade floor</h3>
          <p className="mt-2 text-fg-2">The vault contract checks the onchain grade before every allocation and exits a market that falls below it.</p>
        </Link>
        <Link href="/borrow" className="card group flex flex-col p-7 transition-shadow hover:shadow-[0_0_0_1px_rgb(110_139_255/0.45),0_20px_60px_-20px_rgb(110_139_255/0.45)]">
          <span className="text-[13px] font-medium text-brand-soft">Borrow</span>
          <h3 className="mt-2 text-[22px] font-semibold tracking-[-0.02em]">Credit against tokenized treasuries, sized by grade</h3>
          <p className="mt-2 text-fg-2">Post USDY, deJAAA or CETES and borrow USDC up to the limit its grade sets. A downgrade lowers the limit at once.</p>
        </Link>
      </section>
    </>
  );
}
