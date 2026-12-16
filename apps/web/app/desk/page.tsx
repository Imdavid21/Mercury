import Link from "next/link";
import { DeskPanel } from "@/components/desk-panel";
import { GradeMark } from "@/components/grade";
import { StatCards } from "@/components/stat-cards";
import { TokenIcon } from "@/components/token-icon";
import { view } from "@/lib/chain/soroban";
import { PROFILES } from "@/lib/assets/profiles";
import { ASSET_METHODOLOGY, rateAsset } from "@/lib/assets/score";
import { TESTNET, contractUrl, deskId } from "@/lib/testnet";

export const dynamic = "force-dynamic";
export const metadata = { title: "Collateral desk" };

const REDEEM = { instant: "Instant", "same-day": "Same day", daily: "Daily", t2: "T+2", weekly: "Weekly" } as const;
const usd = (n: number) => (n >= 999.5e6 ? `$${(n / 1e9).toFixed(2)}B` : n >= 999.5e3 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`);

async function deskStats() {
  const id = deskId();
  const source = TESTNET.keeper ?? TESTNET.accounts?.deployer;
  if (!id || !source) return null;
  try {
    const [total, debt] = await Promise.all([view<bigint>(id, "total_assets", [], source), view<bigint>(id, "total_debt", [], source)]);
    return { total: Number(total) / 1e7, debt: Number(debt) / 1e7 };
  } catch {
    return null;
  }
}

export default async function Desk() {
  const ratings = PROFILES.map(rateAsset).sort((a, b) => b.gradeIndex - a.gradeIndex || b.score - a.score);
  const stats = await deskStats();
  const grades = Object.fromEntries(ratings.map((r) => [r.symbol, { grade: r.grade, ltv: r.ltv }]));

  return (
    <>
      <section className="night cover-sky -mt-16 pt-16">
        <div className="mx-auto max-w-[1180px] px-6 pb-16 pt-14">
          <h1 className="display max-w-4xl text-[46px] leading-[1.04] text-white sm:text-[68px]">Borrow against tokenized treasuries, at the size their grade allows.</h1>
          <p className="mt-6 max-w-[42rem] text-[17px] leading-relaxed text-lilac">
            Stellar holds over <b className="font-semibold text-white">$3B</b> of tokenized funds and bonds, and about{" "}
            <b className="font-semibold text-white">$2M</b> of it works as lending collateral. The desk grades each asset, checks its price
            against several oracles, and lends USDC up to a limit set by the grade. A downgrade lowers the limit at once.
          </p>
          <p className="mt-4 text-[13px] text-lilac/70">
            Figures from RedStone&apos;s July 2026 report, via{" "}
            <a className="underline decoration-white/30 hover:decoration-white" href="https://crypto.news/stellars-3b-rwa-market-faces-a-2m-defi-gap/">
              crypto.news
            </a>
            .
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-[1180px] px-6 pt-14">
        <div className="mb-5 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="display text-[36px] leading-tight">Collateral grades</h2>
            <p className="mt-1 max-w-xl text-ink-2">Real assets on Stellar mainnet, graded with methodology v{ASSET_METHODOLOGY}. The grade sets how much USDC each one can borrow.</p>
          </div>
        </div>
        <div className="overflow-hidden rounded-[14px] border border-rule bg-white">
          <div className="hidden h-11 grid-cols-[minmax(0,2.2fr)_70px_96px_110px_minmax(0,1.3fr)_110px] items-center gap-4 border-b border-rule px-5 text-[13px] text-slate md:grid">
            <span>Asset</span>
            <span>Grade</span>
            <span className="text-right">Can borrow</span>
            <span>Redemption</span>
            <span>Desk can hold it</span>
            <span className="text-right">On Stellar</span>
          </div>
          {ratings.map((r) => (
            <Link
              key={r.symbol}
              href={`/desk/${r.symbol}`}
              className="grid min-h-[68px] grid-cols-[minmax(0,1fr)_56px_64px] items-center gap-3 border-b border-rule px-4 py-2.5 last:border-0 hover:bg-lavender/40 md:grid-cols-[minmax(0,2.2fr)_70px_96px_110px_minmax(0,1.3fr)_110px] md:gap-4 md:px-5"
            >
              <span className="flex min-w-0 items-center gap-3.5">
                <TokenIcon symbol={r.symbol} size={30} />
                <span className="flex min-w-0 flex-col leading-tight">
                  <b className="font-semibold text-ink">{r.symbol}</b>
                  <em className="truncate text-[13px] not-italic text-slate">{r.profile.name}</em>
                </span>
              </span>
              <GradeMark grade={r.grade} />
              <span className="text-right font-semibold tabular-nums text-ink">{Math.round(r.ltv * 100)}%</span>
              <span className="hidden text-ink-2 md:block">{REDEEM[r.profile.redemption]}</span>
              <span className={`hidden text-[13.5px] md:block ${r.eligible ? "text-good" : "text-weak"}`}>{r.eligible ? "Yes, transfers freely" : "Only with issuer approval"}</span>
              <span className="hidden text-right tabular-nums text-ink-2 md:block">{r.profile.stellarUsd === null ? "Not published" : usd(r.profile.stellarUsd)}</span>
            </Link>
          ))}
        </div>
        <p className="mt-3 text-[13px] text-slate">
          &quot;Can borrow&quot; is the loan-to-value at that grade: AAA 90%, AA 85%, A 75%, BBB 60%, below BBB nothing.
        </p>
      </section>

      <section className="mx-auto max-w-[1180px] px-6 pt-16">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_440px]">
          <div className="min-w-0">
            <h2 className="display text-[36px] leading-tight">The desk on testnet</h2>
            <p className="mt-1 max-w-xl text-ink-2">
              Test tokens stand in for USDY, deJAAA and CETES. Each carries the grade of the real asset, published to the Mercury Ratings contract,
              and the desk reads it before every loan.
            </p>
            {stats && (
              <div className="mt-6">
                <StatCards
                  items={[
                    { label: "USDC in the desk", value: stats.total * 1, format: "usd", note: "Lent in by depositors" },
                    { label: "Borrowed", value: stats.debt, format: "usd", note: "Against graded collateral" },
                    { label: "Utilization", value: stats.total ? stats.debt / stats.total : 0, format: "pct", note: "Share of USDC lent out" },
                    { label: "Borrow rate", value: 0.06, format: "pct2", note: "Fixed, per year" },
                  ]}
                />
              </div>
            )}
            <h3 className="mt-10 text-[17px] font-semibold">What happens on a downgrade</h3>
            <ol className="mt-3 space-y-2 text-[15px] leading-relaxed text-ink-2">
              <li>1. The rater publishes the new grade to the Mercury Ratings contract.</li>
              <li>2. Every loan against that asset gets the lower limit on its next read. No migration, no admin call.</li>
              <li>3. A loan now above its liquidation line can be repaid in part by anyone, who takes collateral at a 3% discount, up to half the debt per call.</li>
            </ol>
            <p className="mt-4 text-[14px] text-slate">The testnet deploy runs this end to end: a tUSDY loan at the AA limit, a downgrade to BBB, then a liquidation.{" "}
              {deskId() && (
                <a className="text-indigo hover:underline" href={contractUrl(deskId())}>
                  See the desk contract and its history
                </a>
              )}
            </p>
          </div>
          <div className="lg:sticky lg:top-24 lg:self-start">
            <DeskPanel grades={grades} />
          </div>
        </div>
      </section>
    </>
  );
}
