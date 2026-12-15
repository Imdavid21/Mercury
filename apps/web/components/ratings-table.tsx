import Link from "next/link";
import { GradeMark } from "@/components/grade";
import { fmtPct, fmtUsd } from "@/lib/format";
import { backstopCover, statusLabel } from "@/lib/rater/score";
import type { MarketRating } from "@/lib/rater/types";

export function RatingsTable({ markets }: { markets: MarketRating[] }) {
  return (
    <div className="overflow-x-auto rounded-[18px] border border-line bg-panel">
      <table className="w-full min-w-[820px] text-sm">
        <thead>
          <tr className="border-b border-line text-left text-faint">
            <th className="px-5 py-3 font-normal">Market</th>
            <th className="px-3 py-3 font-normal">Grade</th>
            <th className="px-3 py-3 text-right font-normal">Score</th>
            <th className="px-3 py-3 text-right font-normal">Supply APY</th>
            <th className="px-3 py-3 text-right font-normal">USDC supplied</th>
            <th className="px-3 py-3 text-right font-normal">Utilization</th>
            <th className="px-3 py-3 text-right font-normal">Backstop cover</th>
            <th className="px-5 py-3 text-right font-normal">Status</th>
          </tr>
        </thead>
        <tbody>
          {markets.map((m) => {
            const cover = backstopCover(m.inputs);
            const status = statusLabel(m.inputs.status);
            return (
              <tr key={m.id} className="group border-b border-line/60 last:border-0 hover:bg-indigo/[0.07]">
                <td className="px-5 py-4">
                  <Link href={`/markets/${m.id}`} className="block">
                    <span className="font-medium text-ink group-hover:underline group-hover:decoration-indigo group-hover:underline-offset-4">
                      {m.inputs.poolName}
                    </span>
                    <span className="mt-0.5 block text-xs text-faint">{m.inputs.protocol} · USDC</span>
                  </Link>
                </td>
                <td className="px-3 py-4">
                  <GradeMark grade={m.grade} />
                </td>
                <td className="num px-3 py-4 text-right text-soft">{m.score}</td>
                <td className="num px-3 py-4 text-right">{fmtPct(m.inputs.market.supplyApy)}</td>
                <td className="num px-3 py-4 text-right text-soft">{fmtUsd(m.inputs.market.suppliedUsd)}</td>
                <td className="num px-3 py-4 text-right text-soft">{fmtPct(m.inputs.market.utilization, 1)}</td>
                <td className="num px-3 py-4 text-right text-soft">
                  {cover === Infinity ? "no debt" : fmtPct(cover, 1)}
                </td>
                <td className={`px-5 py-4 text-right ${status === "Active" ? "text-soft" : "text-weak"}`}>{status}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
