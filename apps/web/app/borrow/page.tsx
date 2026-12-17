import Link from "next/link";
import { DeskPanel } from "@/components/desk-panel";
import { GradeMark } from "@/components/grade";
import { TokenIcon } from "@/components/token-icon";
import { PROFILES } from "@/lib/assets/profiles";
import { rateAsset } from "@/lib/assets/score";
import { view } from "@/lib/chain/soroban";
import { TESTNET, contractUrl, deskId } from "@/lib/testnet";
import { ExtLink } from "@/components/ext-link";
import { soft } from "@/lib/soft";

export const dynamic = "force-dynamic";
export const metadata = { title: "Borrow", description: "Borrow USDC against tokenized treasuries, with a limit set by each asset\u2019s Mercury grade.", alternates: { canonical: "/borrow" } };

export default async function Borrow({ searchParams }: { searchParams: Promise<{ asset?: string }> }) {
  const { asset } = await searchParams;
  // Assets anyone can post come first; ones that need issuer approval sit below as coming soon.
  const ratings = PROFILES.map(rateAsset).sort(
    (a, b) => Number(b.eligible) - Number(a.eligible) || b.gradeIndex - a.gradeIndex || b.score - a.score,
  );
  const grades = Object.fromEntries(ratings.map((r) => [r.symbol, { grade: r.grade, ltv: r.ltv }]));
  const desk = deskId();
  const source = TESTNET.keeper ?? TESTNET.accounts?.deployer ?? "";
  const rateBps = desk && source ? await view<{ rate_bps: number }>(desk, "config", [], source).then((c) => Number(c.rate_bps)).catch(soft("desk rate")) : null;

  return (
    <div className="mx-auto max-w-[1240px] px-5 pt-12 sm:px-8">
      <h1 className="display text-[40px] sm:text-[52px]">Borrow</h1>
      <p className="mt-3 max-w-[40rem] text-[17px] text-fg-2">
        Borrow USDC against tokenized treasuries. Each asset&apos;s grade sets its borrow limit, and a downgrade lowers it at once.
      </p>

      <div className="mt-10 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="card overflow-x-auto">
          <table className="table w-full min-w-[560px] text-[14px]" aria-label="Collateral you can borrow against">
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
                <tr key={r.symbol} className={`group transition-colors hover:bg-raised ${r.eligible ? "" : "opacity-60"}`}>
                  <td className="!pl-5">
                    <Link href={`/assets/${r.symbol}`} className="flex items-center gap-3">
                      <TokenIcon symbol={r.symbol} size={28} />
                      <span className="flex min-w-0 flex-col leading-tight">
                        <b className="font-medium group-hover:text-brand">{r.symbol}</b>
                        <span className="mt-0.5 max-w-[16rem] truncate text-[13px] text-fg-3">{r.profile.name}</span>
                      </span>
                    </Link>
                  </td>
                  <td>
                    <GradeMark grade={r.grade} />
                  </td>
                  <td className="num text-right font-medium">{Math.round(r.ltv * 100)}%</td>
                  <td className="!pr-5 text-[13px] text-fg-2">{r.eligible ? r.profile.issuer : <span className="chip">Coming soon, issuer approval</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:sticky lg:top-24">
          <DeskPanel grades={grades} initial={asset} rateBps={rateBps} />
          {desk && (
            <p className="mt-3 text-center text-[13px] text-fg-3">
              <ExtLink className="hover:text-fg hover:underline" href={contractUrl(desk)}>
                Desk contract and history
              </ExtLink>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
