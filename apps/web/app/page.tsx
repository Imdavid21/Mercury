import Link from "next/link";
import { FloorDemo } from "@/components/floor-demo";
import { RatingsBoard } from "@/components/ratings-board";
import { toRow } from "@/lib/board";
import BlurText from "@/components/reactbits/BlurText";
import CountUp from "@/components/reactbits/CountUp";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import { fmtAgo } from "@/lib/format";
import { getSnapshot, type Snapshot } from "@/lib/rater/blend";

export const dynamic = "force-dynamic";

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

  return (
    <>
      <section className="glow relative -mt-16 overflow-hidden pt-16">
        <div className="mx-auto grid max-w-[1180px] items-center gap-10 px-6 pb-16 pt-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:pb-20 lg:pt-20">
          <div>
            <h1 className="display text-[46px] sm:text-[84px]">
              <BlurText text="Lend where the grade holds." delay={90} animateBy="words" direction="bottom" />
            </h1>
            <p className="mt-6 max-w-[30rem] text-[17px] leading-relaxed text-fg-2">
              Credit ratings for every USDC lending market on Stellar, and vaults that refuse anything below their floor.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <a href="#board" className="btn btn-primary">
                See the ratings
              </a>
              <Link href="/vaults" className="btn btn-secondary">
                Open a vault
              </Link>
            </div>
            {snap && (
              <dl className="mt-14 grid max-w-[34rem] grid-cols-3 gap-6">
                {[
                  { k: "Markets rated", v: <CountUp to={markets.length} duration={1.4} /> },
                  { k: "USDC supplied", v: <CountUp to={supplied} duration={1.6} prefix="$" format="compact" /> },
                  { k: "Rated BBB or above", v: <CountUp to={ig} duration={1.4} suffix={` of ${markets.length}`} /> },
                ].map((x) => (
                  <div key={x.k}>
                    <dd className="figure text-[34px] leading-none text-fg">{x.v}</dd>
                    <dt className="mt-2 text-[13px] text-fg-3">{x.k}</dt>
                  </div>
                ))}
              </dl>
            )}
          </div>
          <FloorDemo rows={markets.map((m) => ({ id: m.id, name: m.inputs.poolName, grade: m.grade, supplied: m.inputs.market.suppliedUsd }))} />
        </div>
      </section>

      <section id="board" className="mx-auto max-w-[1180px] scroll-mt-24 px-6 pt-12">
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="display text-[40px] leading-tight">Rating board</h2>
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

      <section className="mx-auto mt-16 max-w-[1180px] px-6">
        <SpotlightCard className="!rounded-panel !p-8 sm:!p-10">
          <div className="grid items-center gap-6 sm:grid-cols-[1fr_auto]">
            <h2 className="display max-w-xl text-[30px] leading-tight sm:text-[36px]">Borrow USDC against tokenized treasuries.</h2>
            <Link href="/desk" className="btn btn-primary justify-self-start sm:justify-self-end">
              Open the desk
            </Link>
          </div>
        </SpotlightCard>
      </section>
    </>
  );
}
