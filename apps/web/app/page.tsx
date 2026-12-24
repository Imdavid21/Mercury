import Link from "next/link";
import { ExtLink } from "@/components/ext-link";
import { Guess } from "@/components/home/guess";
import { Statement } from "@/components/home/statement";
import { LiquidMark } from "@/components/home/liquid-mark";
import { ByNetwork } from "@/components/network";
import { BoardInfo } from "@/components/board-info";
import { RatingsBoard } from "@/components/ratings-board";
import { PROFILES } from "@/lib/assets/profiles";
import { rateAsset } from "@/lib/assets/score";
import { displayName, toAssetRow, toRow } from "@/lib/board";
import { fmtAgo, fmtPct, fmtUsd } from "@/lib/format";
import { getHistory } from "@/lib/history";
import { getLive } from "@/lib/live";
import { nudgeKeeper } from "@/lib/keeper/nudge";
import { PROTOCOLS } from "@/lib/rater/protocols";
import { guessable, passesVaults, plainFacts } from "@/lib/plain";
import { getTestnetSnapshot } from "@/lib/rater/blend";
import { soft } from "@/lib/soft";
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
  const [history, test] = await Promise.all([historyP, getTestnetSnapshot().catch(soft("testnet snapshot"))]);
  nudgeKeeper(history.latest);
  const snap = live?.snap ?? null;
  // Only markets a deposit reaches right now.
  const markets = live?.markets ?? [];
  const byId = new Map(markets.map((m) => [m.id, m]));
  const supplied = markets.reduce((a, m) => a + m.inputs.market.suppliedUsd, 0);
  const assets = PROFILES.map(rateAsset).sort((a, b) => b.gradeIndex - a.gradeIndex || b.score - a.score);

  const last = history.actions.find((a) => byId.has(a.pool));

  return (
    <>
      <section className="relative isolate -mt-[76px] flex min-h-[min(100svh,960px)] flex-col justify-end overflow-hidden" aria-label="Mercury">
        <div className="absolute inset-0 -z-10">
          <LiquidMark />
          <div className="absolute inset-x-0 top-[70px] h-16 bg-gradient-to-b from-black to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-black via-black/70 to-transparent lg:h-1/3 lg:via-black/20" />
        </div>
        <div className="mx-auto w-full max-w-[1240px] px-5 pb-28 pt-[44svh] sm:px-8 md:pb-14 lg:pb-24 lg:pt-40">
          <h1 className="display text-[60px] leading-[0.92] sm:text-[96px] lg:text-[128px]">
            Money,
            <br />
            made liquid.
          </h1>
          <p className="mt-6 text-[19px] text-fg sm:text-[24px]">Post-quantum credit ratings for Stellar.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#markets" className="btn btn-primary">
              Open live markets
            </a>
            <Link href="/borrow" className="btn btn-secondary">
              Borrow
            </Link>
          </div>
        </div>
      </section>

      <Statement
        text="Know before you lend."
        logos={Object.values(PROTOCOLS)
          .filter((p, i, all) => all.findIndex((x) => x.logo === p.logo) === i)
          .map((p) => ({ src: p.logo, name: p.name.replace(/ [vV][\d.]+$/, "") }))}
      />
      <Guess
        cards={guessable(snap?.markets ?? []).map((m) => ({
          id: m.id,
          name: displayName(m.inputs.poolName),
          protocol: m.inputs.protocol,
          symbols: toRow(m).symbols,
          apy: fmtPct(m.inputs.market.supplyApy),
          size: fmtUsd(m.inputs.market.suppliedUsd),
          grade: m.grade,
          passes: passesVaults(m.grade),
          facts: plainFacts(m),
        }))}
      />

      <ByNetwork
        mainnet={
          <>
      {markets.length > 0 && (
        <dl className="mx-auto grid max-w-[1240px] grid-cols-2 gap-y-8 px-5 pt-28 sm:grid-cols-4 lg:pt-44 sm:px-8">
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
          <div className="flex items-center gap-4">
            <h2 className="display text-[40px] sm:text-[52px]">{live?.routes ? "Live markets" : "Open markets"}</h2>
            <BoardInfo>
              {snap && (
                <span className="mt-3 block">
                  Read from mainnet {fmtAgo(snap.readAt)}.{live?.routes && ` Each market took a simulated USDC deposit ${fmtAgo(live.routes.at)}.`}
                </span>
              )}
              {last && (
                <span className="mt-3 block">
                  Latest change: {displayName(byId.get(last.pool)!.inputs.poolName)}{" "}
                  {last.from && last.kind !== "assigned" ? `went from ${last.from} to ${last.to}` : `was first rated ${last.to}`} {fmtAgo(last.at)}.{" "}
                  <ExtLink href={txUrl(last.tx)} className="underline decoration-line-2 hover:text-fg">
                    Transaction
                  </ExtLink>
                </span>
              )}
              {snap && snap.markets.length > markets.length && (
                <span className="mt-3 block">
                  {snap.markets.length - markets.length} more rated markets are not taking deposits. They are in the{" "}
                  <Link href="/api/markets" prefetch={false} className="underline decoration-line-2 hover:text-fg">
                    data API
                  </Link>
                  .
                </span>
              )}
            </BoardInfo>
          </div>
          {snap && !live?.routes && <p className="text-[14px] text-weak">Mainnet did not answer just now, so deposits are switched off.</p>}
        </div>
        {failure ? (
          <div className="card p-6 text-fg-2">Mainnet could not be read just now ({failure}). The board fills on the next request.</div>
        ) : (
          <RatingsBoard rows={markets.map((m) => toRow(m, live?.ready(m)))} assets={assets.filter((a) => a.eligible).map(toAssetRow)} />
        )}
      </section>
          </>
        }
        testnet={
          <section id="markets" className="mx-auto max-w-[1240px] scroll-mt-24 px-5 pt-16 sm:px-8">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div className="flex items-center gap-4">
                <h2 className="display text-[40px] sm:text-[52px]">Test markets</h2>
                <BoardInfo />
              </div>
              <Link href="/earn" className="btn btn-secondary">
                Deposit through a vault
              </Link>
            </div>
            {test?.markets.length ? <RatingsBoard rows={test.markets.map((m) => toRow(m))} assets={[]} /> : <p className="text-fg-2">Testnet did not answer just now.</p>}
          </section>
        }
      />
    </>
  );
}
