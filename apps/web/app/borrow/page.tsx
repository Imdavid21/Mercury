import Link from "next/link";
import { DeskPanel, type DeskAsset } from "@/components/desk-panel";
import { GradeMark } from "@/components/grade";
import { Info } from "@/components/info";
import { ByNetwork, SwitchTo } from "@/components/network";
import { TokenIcon } from "@/components/token-icon";
import { DESK_ASSETS } from "@/lib/assets/desk";
import { PROFILES } from "@/lib/assets/profiles";
import { LTV_BPS, rateAsset } from "@/lib/assets/score";
import { addr, view } from "@/lib/chain/soroban";
import { fmtUsd, fromUnits7 } from "@/lib/format";
import { TESTNET, deskId } from "@/lib/testnet";
import { soft } from "@/lib/soft";

export const revalidate = 60;
export const metadata = { title: "Borrow", description: "Borrow USDC against tokenized treasuries, with a limit set by each asset\u2019s Mercury grade.", alternates: { canonical: "/borrow" } };

interface DeskConfig {
  rate_bps: number;
  liq_buffer_bps: number;
  liq_bonus_bps: number;
  max_rating_age: bigint | number;
  ltv_bps: number[];
}

/** What the desk contract says right now. Every figure on the page that is not a reference price comes from here. */
async function readDesk() {
  const desk = deskId();
  const source = TESTNET.keeper ?? TESTNET.accounts?.deployer ?? "";
  if (!desk || !source) return null;
  const ask = <T,>(fn: string) => view<T>(desk, fn, [], source);
  try {
    const [config, cash, debt] = await Promise.all([ask<DeskConfig>("config"), ask<bigint>("cash"), ask<bigint>("total_debt")]);
    return { config, cash: fromUnits7(cash), debt: fromUnits7(debt) };
  } catch (e) {
    return soft("desk state")(e);
  }
}

/** Prices the desk itself uses, from the Price Guard contract. The deploy-time price stands in if testnet does not answer. */
async function readPrices(): Promise<Record<string, number>> {
  const guard = TESTNET.contracts["Price Guard"];
  const source = TESTNET.keeper ?? TESTNET.accounts?.deployer ?? "";
  const rows = await Promise.all(
    DESK_ASSETS.map(async (a) => {
      const token = TESTNET.desk?.assets[a.symbol];
      const p = guard && token ? await view<{ price: bigint; decimals: number }>(guard, "price", [addr(token)], source).catch(() => null) : null;
      return [a.symbol, p ? Number(p.price) / 10 ** Number(p.decimals) : a.price] as const;
    }),
  );
  return Object.fromEntries(rows);
}

export default async function Borrow() {
  // Assets anyone can post come first; ones that need issuer approval sit below as coming soon.
  const ratings = PROFILES.map(rateAsset).sort(
    (a, b) => Number(b.eligible) - Number(a.eligible) || b.gradeIndex - a.gradeIndex || b.score - a.score,
  );
  const price = await readPrices();
  const listed = ratings.filter((r) => r.eligible && price[r.symbol] !== undefined);
  const assets: Record<string, DeskAsset> = Object.fromEntries(listed.map((r) => [r.symbol, { grade: r.grade, ltv: r.ltv, price: price[r.symbol] }]));

  const state = await readDesk();
  const cfg = state?.config;
  const rateBps = cfg ? Number(cfg.rate_bps) : null;
  const ltvBps = cfg ? cfg.ltv_bps.map(Number) : LTV_BPS;
  const buffer = cfg ? Number(cfg.liq_buffer_bps) : 500;
  const bonus = cfg ? Number(cfg.liq_bonus_bps) : 300;
  const total = state ? state.cash + state.debt : 0;
  const utilization = state && total > 0 ? state.debt / total : null;

  return (
    <div className="mx-auto max-w-[1240px] px-4 pt-6 sm:px-8 sm:pt-10 lg:pt-14">
      <div className="flex items-center gap-4">
        <h1 className="display text-[40px] sm:text-[72px]">Borrow</h1>
        <Info label="How loans work" href="/docs/earn-and-borrow">
          The asset&apos;s grade sets your limit: AAA {pct(ltvBps[7])}, AA {pct(ltvBps[6])}, A {pct(ltvBps[5])}, BBB {pct(ltvBps[4])}. A cut lowers it at once. {pct(buffer)} above
          the limit, anyone can repay part of the loan for collateral worth {pct(bonus)} more.
        </Info>
      </div>

      <ByNetwork
        mainnet={
          <div className="card mt-6 flex flex-col items-start gap-5 p-5 lg:mt-10 sm:p-8 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[17px] sm:text-[19px]">Loans are not on mainnet yet.</p>
            <SwitchTo to="testnet">Borrow on testnet</SwitchTo>
          </div>
        }
        testnet={
          <>
      {/* On a phone the loan comes first, then the figures behind it. */}
      <div className="mt-6 grid items-start gap-4 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-6">
      <dl className="card max-lg:order-2 grid lg:col-span-2 grid-cols-2 divide-line max-lg:[&>*:nth-child(-n+2)]:border-b max-lg:[&>*:nth-child(odd)]:border-r lg:grid-cols-4 lg:divide-x">
        <Stat k="Ready to borrow" v={state ? fmtUsd(state.cash) : "n/a"} sub="USDC in the desk now" />
        <Stat k="Lent out" v={state ? fmtUsd(state.debt) : "n/a"} sub={utilization === null ? "of the desk's funds" : `${(utilization * 100).toFixed(0)}% of the desk's funds`} />
        <Stat k="Borrow rate" v={rateBps === null ? "n/a" : `${(rateBps / 100).toFixed(2)}%`} sub="a year, fixed" accent />
        <Stat k="Lenders earn" v={rateBps === null || utilization === null ? "n/a" : `${((rateBps / 100) * utilization).toFixed(2)}%`} sub="a year, at this utilization" />
      </dl>

        <div className="max-lg:order-1 lg:sticky lg:top-24 lg:col-start-2 lg:row-start-2">
          <DeskPanel assets={assets} rateBps={rateBps} rules={{ ltvBps, liqBufferBps: buffer }} />
        </div>

        <div className="min-w-0 max-lg:order-3 lg:col-start-1 lg:row-start-2">
          <div className="card overflow-x-auto">
            <table className="table w-full text-[15px] max-sm:table-fixed sm:min-w-[560px]" aria-label="Collateral you can borrow against">
              <thead>
                <tr>
                  <th className="!pl-6 max-sm:!pl-4">Collateral</th>
                  <th className="max-sm:w-[74px]">Grade</th>
                  <th className="!text-right max-sm:w-[78px] max-sm:!pr-4">
                    <span className="sm:hidden">Limit</span>
                    <span className="max-sm:hidden">Borrows up to</span>
                  </th>
                  <th className="!pr-6 max-sm:hidden">Issuer</th>
                </tr>
              </thead>
              <tbody>
                {listed.map((r) => (
                  <tr key={r.symbol} className="group transition-colors hover:bg-raised">
                    <td className="!pl-6 max-sm:overflow-hidden max-sm:!pl-4">
                      <Link href={`/assets/${r.symbol}`} className="flex min-w-0 items-center gap-3">
                        <TokenIcon symbol={r.symbol} size={32} />
                        <span className="flex min-w-0 flex-col leading-tight">
                          <b className="font-semibold group-hover:text-brand">{r.symbol}</b>
                          <span className="mt-0.5 truncate text-[14px] text-fg-2 sm:max-w-[16rem]">
                            {r.profile.name}
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td>
                      <GradeMark grade={r.grade} />
                    </td>
                    <td className="num text-right font-semibold max-sm:!pr-4">{Math.round(r.ltv * 100)}%</td>
                    <td className="!pr-6 text-[14px] text-fg-2 max-sm:hidden">{r.profile.issuer}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
          </>
        }
      />
    </div>
  );
}

const pct = (bps: number | undefined) => `${((bps ?? 0) / 100).toFixed(0)}%`;

function Stat({ k, v, sub, accent }: { k: string; v: string; sub: string; accent?: boolean }) {
  return (
    <div className="px-4 py-4 sm:px-8 sm:py-6">
      <dt className="text-[14px] text-fg-2">{k}</dt>
      <dd className={`figure mt-2 text-[22px] sm:mt-2.5 sm:text-[28px] leading-none ${accent ? "text-brand" : "text-fg"}`}>{v}</dd>
      <dd className="mt-2 text-[13px] text-fg-3">{sub}</dd>
    </div>
  );
}
