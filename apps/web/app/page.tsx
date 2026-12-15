import Link from "next/link";
import { Mark } from "@/components/mark";
import { Tile } from "@/components/orbits";
import { RatingsTable } from "@/components/ratings-table";
import { fmtAgo, fmtUsd } from "@/lib/format";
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
  const investment = markets.filter((m) => m.gradeIndex >= 4).length;

  return (
    <>
      <section className="mx-auto max-w-6xl px-5 pt-6">
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="hero-sky fade-in relative flex min-h-[420px] flex-col items-center overflow-hidden rounded-[18px] px-8 pt-16 text-center lg:col-span-2">
            <h1 className="font-serif text-[44px] font-normal leading-[1.08] tracking-[-0.01em] text-white sm:text-[60px]">
              Every Stellar lending market, rated.
              <br />
              <span className="text-lilac">Yield that holds its grade.</span>
            </h1>
            <p className="mt-6 max-w-lg text-base leading-relaxed text-lilac/90">
              Mercury grades every USDC market on Blend from onchain data, refreshed every ten minutes. Its vaults lend
              only to markets at or above their floor.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3 pb-14">
              <a
                href="#markets"
                className="inline-flex min-h-10 items-center rounded-full bg-white px-5 text-[13px] font-semibold text-ink-navy transition hover:bg-lavender"
              >
                See the ratings
              </a>
              <Link
                href="/methodology"
                className="inline-flex min-h-10 items-center rounded-full border border-white/25 bg-white/10 px-5 text-[13px] font-semibold text-white transition hover:bg-white/20"
              >
                How grades work
              </Link>
            </div>
          </div>
          <div className="fade-in [animation-delay:120ms]">
            <Tile />
          </div>
        </div>

        <div className="mt-6 grid gap-3 rounded-[18px] bg-cream p-3 sm:grid-cols-4">
          <Stat label="Markets rated" value={snap ? String(markets.length) : "n/a"} note="Blend v2 and v2.1" />
          <Stat label="USDC supplied" value={snap ? fmtUsd(supplied) : "n/a"} note="Across rated markets" />
          <Stat label="BBB or better" value={snap ? `${investment} of ${markets.length}` : "n/a"} note="Investment grade" />
          <Stat label="Last read" value={snap ? fmtAgo(snap.readAt) : "n/a"} note="Stellar mainnet" />
        </div>
      </section>

      <section id="markets" className="mx-auto max-w-6xl scroll-mt-20 px-5 pt-16">
        <div className="mb-6 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <h2 className="font-serif text-[34px] font-normal tracking-[-0.01em]">Markets</h2>
          <p className="font-mono text-xs text-faint">USDC supply · Blend reward zones · mainnet</p>
        </div>
        {failure ? (
          <div className="rounded-[18px] border border-line bg-panel p-6 text-soft">
            Mainnet data could not be read just now ({failure}). Ratings refresh on the next request.
          </div>
        ) : (
          <RatingsTable markets={markets} />
        )}
        {snap && snap.errors.length > 0 && (
          <p className="mt-4 font-mono text-xs text-faint">
            {snap.errors.length} pool{snap.errors.length > 1 ? "s" : ""} could not be read this round and are not shown.
          </p>
        )}
      </section>
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
      <div className="flex items-center gap-2">
        <Mark className="h-[18px] w-[18px]" color="#5b65dc" strokeWidth={2.4} />
        <span className="text-xs font-medium text-slate">{label}</span>
      </div>
      <div className="num font-serif text-[30px] font-medium leading-tight tracking-[-0.01em] text-ink-navy">{value}</div>
      <div className="font-mono text-[11px] text-slate">{note}</div>
    </div>
  );
}
