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

export const revalidate = 60;
export const metadata = { title: "Borrow", description: "Borrow USDC against tokenized treasuries, with a limit set by each asset\u2019s Mercury grade.", alternates: { canonical: "/borrow" } };

export default async function Borrow() {
  // Assets anyone can post come first; ones that need issuer approval sit below as coming soon.
  const ratings = PROFILES.map(rateAsset).sort(
    (a, b) => Number(b.eligible) - Number(a.eligible) || b.gradeIndex - a.gradeIndex || b.score - a.score,
  );
  const grades = Object.fromEntries(ratings.map((r) => [r.symbol, { grade: r.grade, ltv: r.ltv }]));
  const desk = deskId();
  const source = TESTNET.keeper ?? TESTNET.accounts?.deployer ?? "";
  const rateBps = desk && source ? await view<{ rate_bps: number }>(desk, "config", [], source).then((c) => Number(c.rate_bps)).catch(soft("desk rate")) : null;

  return (
    <div className="mx-auto max-w-[1240px] px-5 pt-10 sm:px-8 lg:pt-14">
      <h1 className="display text-[48px] sm:text-[72px]">Borrow</h1>
      <p className="mt-5 max-w-[36rem] text-[19px] leading-relaxed text-fg-2">USDC loans against tokenized treasuries. The asset&apos;s grade sets the limit, and a downgrade lowers it at once.</p>

      <div className="mt-10 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_440px]">
        <div className="card overflow-x-auto">
          <table className="table w-full text-[15px] max-sm:table-fixed sm:min-w-[560px]" aria-label="Collateral you can borrow against">
            <thead>
              <tr>
                <th className="!pl-6 max-sm:!pl-5">Collateral</th>
                <th className="max-sm:w-[74px]">Grade</th>
                <th className="!text-right max-sm:w-[78px] max-sm:!pr-5">
                  <span className="sm:hidden">Limit</span>
                  <span className="max-sm:hidden">Borrows up to</span>
                </th>
                <th className="!pr-6 max-sm:hidden">Issuer</th>
              </tr>
            </thead>
            <tbody>
              {ratings.map((r) => (
                <tr key={r.symbol} className={`group transition-colors hover:bg-raised ${r.eligible ? "" : "opacity-50"}`}>
                  <td className="!pl-6 max-sm:overflow-hidden max-sm:!pl-5">
                    <Link href={`/assets/${r.symbol}`} className="flex min-w-0 items-center gap-3">
                      <TokenIcon symbol={r.symbol} size={32} />
                      <span className="flex min-w-0 flex-col leading-tight">
                        <b className="font-semibold group-hover:text-brand">{r.symbol}</b>
                        <span className="mt-0.5 truncate text-[14px] text-fg-2 sm:max-w-[16rem]">
                          {r.eligible ? r.profile.name : <span className="sm:hidden">Needs approval</span>}
                          {!r.eligible && <span className="max-sm:hidden">{r.profile.name}</span>}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td>
                    <GradeMark grade={r.grade} />
                  </td>
                  <td className="num text-right font-semibold max-sm:!pr-5">{Math.round(r.ltv * 100)}%</td>
                  <td className="!pr-6 text-[14px] text-fg-2 max-sm:hidden">{r.eligible ? r.profile.issuer : "Needs issuer approval"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:sticky lg:top-24">
          <DeskPanel grades={grades} rateBps={rateBps} />
          {desk && (
            <p className="mt-4 text-center text-[14px] text-fg-2">
              <ExtLink className="underline decoration-line-2 hover:text-fg" href={contractUrl(desk)}>
                Borrowing contract
              </ExtLink>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
