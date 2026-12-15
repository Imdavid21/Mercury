import Link from "next/link";
import { Orbit } from "@/components/orbit";
import { RatingsBoard } from "@/components/ratings-board";
import { toBody, toRow } from "@/lib/board";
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
  const keeper = status();
  const last = keeper.lastRun;

  return (
    <>
      <section className="night cover-sky relative -mt-16 overflow-hidden pt-16">
        <div className="mx-auto grid max-w-[1180px] items-center gap-10 px-6 pb-16 pt-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:pb-20 lg:pt-20">
          <div>
            <h1 className="display text-[52px] leading-[1.02] text-white sm:text-[76px]">Lend where the grade holds.</h1>
            <p className="mt-6 max-w-[34rem] text-[17px] leading-relaxed text-lilac">
              Mercury rates every USDC lending market on Stellar from onchain data, publishes the grades to the chain,
              and runs vaults that refuse any market below their floor.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <a
                href="#board"
                className="inline-flex min-h-11 items-center rounded-full bg-white px-5 text-[14px] font-semibold text-ink transition-colors hover:bg-lavender"
              >
                See the ratings
              </a>
              <Link
                href="/vaults"
                className="inline-flex min-h-11 items-center rounded-full border border-white/25 px-5 text-[14px] font-semibold text-white transition-colors hover:bg-white/10"
              >
                Open a vault
              </Link>
            </div>
            <p className="num mt-10 text-sm text-lilac/80">
              {snap
                ? `${markets.length} mainnet markets rated, ${fmtUsd(supplied)} of USDC supplied. Last read ${fmtAgo(snap.readAt)}.`
                : "Mainnet data is loading."}
            </p>
          </div>
          <Orbit bodies={markets.map(toBody)} />
        </div>
      </section>

      <section id="board" className="mx-auto max-w-[1180px] scroll-mt-24 px-6 pt-20">
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="display text-[40px] leading-tight">Rating board</h2>
            <p className="mt-1 max-w-xl text-ink-2">
              USDC supply markets on Blend v2, Blend v2.1 and Templar Precept. Select a grade to filter, or a column to sort.
            </p>
          </div>
          {snap && <p className="num text-sm text-slate">Read from mainnet {fmtAgo(snap.readAt)}</p>}
        </div>
        {failure ? (
          <div className="rounded-xl border border-rule bg-white p-6 text-ink-2">
            Mainnet could not be read just now ({failure}). The board fills on the next request.
          </div>
        ) : (
          <RatingsBoard rows={markets.map(toRow)} />
        )}
        {snap && snap.errors.length > 0 && (
          <p className="mt-3 text-sm text-slate">
            {snap.errors.length} source{snap.errors.length > 1 ? "s" : ""} did not answer this round. Their last good
            grades are shown where available.
          </p>
        )}
      </section>

      <section className="mx-auto mt-24 max-w-[1180px] px-6">
        <div className="night overflow-hidden rounded-[22px] px-7 py-10 sm:px-10">
          <h2 className="display max-w-2xl text-[36px] leading-tight">How a grade becomes a rule</h2>
          <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="border-t border-night-rule pt-5">
                <span className="serif-figure text-[15px] text-lilac/70">{i + 1}</span>
                <h3 className="mt-2 text-[17px] font-semibold text-white">{s.title}</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-lilac">{s.body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-10 border-t border-night-rule pt-5 text-sm text-lilac">
            {last && !last.skipped && !last.error
              ? `Last keeper round ${fmtAgo(Math.floor(last.at / 1000))}: published ${last.published.length} grades and made ${last.actions.length} onchain calls.`
              : keeper.handedOver
                ? "The keeper runs every 30 minutes."
                : "The keeper starts once its testnet key is set."}{" "}
            <Link href="/vaults" className="text-white underline decoration-white/30 hover:decoration-white">
              See the vaults
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
