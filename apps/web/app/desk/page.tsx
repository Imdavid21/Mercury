import Link from "next/link";
import { DeskPanel } from "@/components/desk-panel";
import { GradeMark } from "@/components/grade";
import { TokenIcon } from "@/components/token-icon";
import { PROFILES } from "@/lib/assets/profiles";
import { rateAsset } from "@/lib/assets/score";
import { contractUrl, deskId } from "@/lib/testnet";

export const dynamic = "force-dynamic";
export const metadata = { title: "Collateral desk" };

export default function Desk() {
  const ratings = PROFILES.map(rateAsset).sort((a, b) => b.gradeIndex - a.gradeIndex || b.score - a.score);
  const grades = Object.fromEntries(ratings.map((r) => [r.symbol, { grade: r.grade, ltv: r.ltv }]));
  const desk = deskId();

  return (
    <div className="glow -mt-16 pt-16">
      <div className="mx-auto max-w-[1180px] px-6 pb-8 pt-14">
        <h1 className="display max-w-3xl text-[44px] sm:text-[68px]">Borrow USDC against tokenized treasuries.</h1>
        <p className="mt-5 max-w-[38rem] text-[17px] text-fg-2">
          The grade sets how much each asset can borrow, and a downgrade lowers the limit at once. Stellar holds over $3B of tokenized funds and about $2M
          works as collateral (
          <a className="underline decoration-white/30 hover:decoration-white" href="https://crypto.news/stellars-3b-rwa-market-faces-a-2m-defi-gap/">
            RedStone
          </a>
          ).
        </p>

        <div className="mt-12 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_420px]">
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-[minmax(0,1fr)_64px_80px] gap-3 px-5 text-[13px] text-fg-3">
              <span>Asset</span>
              <span>Grade</span>
              <span className="text-right">Borrows up to</span>
            </div>
            {ratings.map((r) => (
              <Link
                key={r.symbol}
                href={`/desk/${r.symbol}`}
                className="card grid min-h-[72px] grid-cols-[minmax(0,1fr)_64px_80px] items-center gap-3 px-5 py-3 transition-colors duration-200 hover:bg-raised"
              >
                <span className="flex min-w-0 items-center gap-3.5">
                  <TokenIcon symbol={r.symbol} size={30} />
                  <span className="flex min-w-0 flex-col leading-tight">
                    <b className="font-medium text-fg">{r.symbol}</b>
                    <em className="truncate text-[13px] not-italic text-fg-3">{r.eligible ? r.profile.name : "Needs issuer approval"}</em>
                  </span>
                </span>
                <GradeMark grade={r.grade} />
                <span className="text-right font-medium tabular-nums text-fg">{Math.round(r.ltv * 100)}%</span>
              </Link>
            ))}
          </div>

          <div className="lg:sticky lg:top-24">
            <DeskPanel grades={grades} />
            {desk && (
              <p className="mt-3 text-center text-[13px] text-fg-3">
                <a className="hover:text-fg" href={contractUrl(desk)}>
                  Desk contract and history
                </a>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
