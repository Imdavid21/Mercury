import Link from "next/link";
import { displayName } from "@/lib/board";
import { fmtPct, fmtUsd } from "@/lib/format";
import { SDF_BUFFER_BENCHMARK, backstopCover, controlOf } from "@/lib/rater/score";
import type { MarketRating } from "@/lib/rater/types";

/**
 * Three things the last read of mainnet says, worked out from the same inputs as the grades. Nothing here is
 * written by hand: if a pool tops up its backstop or rotates its admin key, the sentence changes on the next read.
 */
export function Findings({ markets }: { markets: MarketRating[] }) {
  if (!markets.length) return null;
  const live = markets.filter((m) => m.inputs.market.suppliedUsd >= 100);
  const sum = (list: MarketRating[]) => list.reduce((a, m) => a + m.inputs.market.suppliedUsd, 0);

  // First-loss capital against what is lent out.
  const withBuffer = live.filter((m) => m.inputs.hasBackstop !== false && m.inputs.backstopRead !== false && backstopCover(m.inputs) !== Infinity);
  const meets = withBuffer.filter((m) => backstopCover(m.inputs) >= SDF_BUFFER_BENCHMARK);
  const closest = withBuffer.slice().sort((a, b) => backstopCover(b.inputs) - backstopCover(a.inputs))[0];
  const none = live.filter((m) => m.inputs.hasBackstop === false);

  // Pools one key can change.
  const single = live.filter((m) => controlOf(m.inputs).kind === "single").sort((a, b) => b.inputs.market.suppliedUsd - a.inputs.market.suppliedUsd);

  // Markets where a modest gap in collateral reaches lenders.
  const fragile = live.filter((m) => m.stress && m.stress.breakEven < 0.15).sort((a, b) => b.inputs.market.suppliedUsd - a.inputs.market.suppliedUsd);

  const items: { figure: string; body: React.ReactNode; tone: string }[] = [
    {
      figure: `${meets.length} of ${live.length}`,
      tone: meets.length ? "text-fg" : "text-bad",
      body: (
        <>
          markets hold first-loss capital worth {fmtPct(SDF_BUFFER_BENCHMARK, 0)} of what they have lent out, the benchmark in SDF&apos;s security standards.
          {closest && (
            <>
              {" "}
              The closest is <MarketLink m={closest} /> at {fmtPct(backstopCover(closest.inputs), 1)}.
            </>
          )}
          {none.length > 0 && ` ${none.length} have none at all.`}
        </>
      ),
    },
  ];
  if (single.length)
    items.push({
      figure: fmtUsd(sum(single)),
      tone: "text-weak",
      body: (
        <>
          of USDC sits in {single.length === 1 ? "a pool" : `${single.length} pools`} that one key can change: <MarketLink m={single[0]} />
          {single.length > 1 ? ` and ${single.length - 1} more` : ""}. Mercury follows each admin address down to the signers behind it.
        </>
      ),
    });
  if (fragile.length)
    items.push({
      figure: fmtUsd(sum(fragile)),
      tone: "text-weak",
      body: (
        <>
          of USDC is lent where a sudden fall of 15% or less in the collateral would reach lenders:{" "}
          <MarketLink m={fragile[0]} />
          {fragile.length > 1 ? ` and ${fragile.length - 1} more` : ""}. A worst case with every borrower at the limit.
        </>
      ),
    });

  return (
    <div className={`grid gap-6 ${items.length === 3 ? "md:grid-cols-3" : items.length === 2 ? "md:grid-cols-2" : ""}`}>
      {items.map((x) => (
        <div key={x.figure} className="card p-6 sm:p-7">
          <p className={`figure text-[34px] leading-none ${x.tone}`}>{x.figure}</p>
          <p className="mt-4 leading-relaxed text-fg-2">{x.body}</p>
        </div>
      ))}
    </div>
  );
}

function MarketLink({ m }: { m: MarketRating }) {
  return (
    <Link href={`/markets/${m.id}`} className="font-semibold text-fg underline decoration-line-2 hover:text-brand">
      {displayName(m.inputs.poolName)}
    </Link>
  );
}
