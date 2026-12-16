import Link from "next/link";
import { DeskPanel } from "@/components/desk-panel";
import { GradeMark } from "@/components/grade";
import { TokenIcon } from "@/components/token-icon";
import { PROFILES } from "@/lib/assets/profiles";
import { rateAsset } from "@/lib/assets/score";
import { contractUrl, deskId } from "@/lib/testnet";

export const dynamic = "force-dynamic";
export const metadata = { title: "Borrow" };

export default async function Borrow({ searchParams }: { searchParams: Promise<{ asset?: string }> }) {
  const { asset } = await searchParams;
  const ratings = PROFILES.map(rateAsset).sort((a, b) => b.gradeIndex - a.gradeIndex || b.score - a.score);
  const grades = Object.fromEntries(ratings.map((r) => [r.symbol, { grade: r.grade, ltv: r.ltv }]));
  const desk = deskId();

  return (
    <div className="mx-auto max-w-[1240px] px-5 pt-12 sm:px-8">
      <h1 className="display text-[40px] sm:text-[52px]">Borrow</h1>
      <p className="mt-3 max-w-[40rem] text-[17px] text-fg-2">
        Borrow USDC against tokenized treasuries and credit funds. Each asset&apos;s grade sets how much it can borrow, and a downgrade
        lowers the limit at once.
      </p>

      <div className="mt-10 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="card overflow-x-auto">
          <table className="table w-full min-w-[560px] text-[14.5px]">
            <thead>
              <tr>
                <th className="!pl-5">Collateral</th>
                <th>Grade</th>
                <th className="!text-right">Borrows up to</th>
                <th className="!pr-5">Issuer</th>
              </tr>
            </thead>
            <tbody>
              {ratings.map((r) => (
                <tr key={r.symbol} className="group transition-colors hover:bg-raised">
                  <td className="!pl-5">
                    <Link href={`/assets/${r.symbol}`} className="flex items-center gap-3">
                      <TokenIcon symbol={r.symbol} size={28} />
                      <span className="flex min-w-0 flex-col leading-tight">
                        <b className="font-medium group-hover:text-brand">{r.symbol}</b>
                        <span className="mt-0.5 max-w-[16rem] truncate text-[12.5px] text-fg-3">{r.profile.name}</span>
                      </span>
                    </Link>
                  </td>
                  <td>
                    <GradeMark grade={r.grade} />
                  </td>
                  <td className="num text-right font-medium">{Math.round(r.ltv * 100)}%</td>
                  <td className="!pr-5 text-[13.5px] text-fg-2">{r.eligible ? r.profile.issuer : "Needs issuer approval"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:sticky lg:top-24">
          <DeskPanel grades={grades} initial={asset} />
          {desk && (
            <p className="mt-3 text-center text-[13px] text-fg-3">
              <a className="hover:text-fg hover:underline" href={contractUrl(desk)}>
                Desk contract and history
              </a>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
