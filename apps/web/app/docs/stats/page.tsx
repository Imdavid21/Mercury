import { UseOverTime } from "@/components/docs/use-over-time";
import { H2, P, Title } from "@/components/docs/parts";
import { ExtLink } from "@/components/ext-link";
import { GradeMark, gradeBand } from "@/components/grade";
import { DESK_ASSETS } from "@/lib/assets/desk";
import { addr, view } from "@/lib/chain/soroban";
import { fmtAgo, fmtUsd, fromUnits7, shortId } from "@/lib/format";
import { getLive } from "@/lib/live";
import { GRADES } from "@/lib/rater/types";
import { soft } from "@/lib/soft";
import { actionName, busiestHour, columns, lastHour, latestStats, type Share, type TestnetStats } from "@/lib/stats";
import { TESTNET, VAULTS, contractUrl, deskAssets, deskId, txUrl, vaultId } from "@/lib/testnet";

export const revalidate = 60;
export const metadata = {
  title: "Stats",
  description: "Markets and dollars Mercury rates on mainnet, and how much its testnet products are used, with our own bots counted apart.",
  alternates: { canonical: "/docs/stats" },
};

const BAND = { good: "bg-good", fair: "bg-fair", weak: "bg-weak", bad: "bg-bad" } as const;
const whole = (n: number) => n.toLocaleString("en-US");

/** What the testnet contracts hold right now, each figure read from the contract itself. Null where it did not answer. */
async function readHeld() {
  const desk = deskId();
  const source = TESTNET.keeper ?? TESTNET.accounts?.deployer ?? "";
  if (!desk || !source) return { vaults: null, lent: null, borrowed: null, collateral: null };
  const guard = TESTNET.contracts["Price Guard"];
  const amount = async (id: string, fn: string) => fromUnits7(await view<bigint>(id, fn, [], source));
  const [vaults, lent, borrowed, collateral] = await Promise.all([
    Promise.all(VAULTS.map((v) => amount(vaultId(v.label), "total_assets"))).then(total).catch(soft("vault totals")),
    amount(desk, "total_assets").catch(soft("desk total")),
    amount(desk, "total_debt").catch(soft("desk debt")),
    Promise.all(
      Object.entries(deskAssets()).map(async ([symbol, token]) => {
        const held = fromUnits7(await view<bigint>(token, "balance", [addr(desk)], source));
        const price = await view<{ price: bigint; decimals: number }>(guard, "price", [addr(token)], source)
          .then((p) => Number(p.price) / 10 ** Number(p.decimals))
          .catch(() => DESK_ASSETS.find((a) => a.symbol === symbol)?.price ?? 0);
        return held * price;
      }),
    ).then(total).catch(soft("desk collateral")),
  ]);
  return { vaults, lent, borrowed, collateral };
}
const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export default async function Stats() {
  const [live, held] = await Promise.all([getLive().catch(soft("live markets")), readHeld()]);
  const counted = await latestStats();
  const rated = live?.snap.markets ?? [];
  const spread = GRADES.map((grade) => {
    const of = rated.filter((m) => m.grade === grade);
    return { grade, count: of.length, usd: total(of.map((m) => m.inputs.market.suppliedUsd)) };
  }).reverse();
  const usd = (n: number | null) => (n === null ? "n/a" : fmtUsd(n));

  return (
    <>
      <Title lead="What Mercury rates on mainnet, and how much its testnet products are used. Testnet tokens have no value.">Stats</Title>

      <H2 id="mainnet">Rated on mainnet</H2>
      {live ? (
        <>
          <Figures
            label="Mainnet coverage"
            items={[
              { k: "Markets rated", v: whole(rated.length), sub: `read ${fmtAgo(live.snap.readAt)}` },
              { k: "USDC supplied in them", v: fmtUsd(total(rated.map((m) => m.inputs.market.suppliedUsd))), sub: "real money, in other teams' pools" },
              { k: live.routes ? "Taking deposits now" : "Open now", v: whole(live.markets.length), sub: live.routes ? "a simulated deposit went through" : "by the pools' own status" },
            ]}
          />
          <Bars label="Markets by grade" head={["Grade", "Markets", "Supplied"]} rows={spread.map((s) => ({ key: s.grade, name: <GradeMark grade={s.grade} />, count: s.count, usd: s.usd, tone: BAND[gradeBand(s.grade)] }))} />
        </>
      ) : (
        <P>Mainnet did not answer just now.</P>
      )}

      <H2 id="held">Held on testnet</H2>
      <P>Test dollars in the vaults and the borrowing desk right now. The first funds came from our own setup script.</P>
      <Figures
        label="Held on testnet"
        items={[
          { k: "In the vaults", v: usd(held.vaults), sub: "Prime, Core and Yield" },
          { k: "Lent to the desk", v: usd(held.lent), sub: "for borrowers to use" },
          { k: "Collateral", v: usd(held.collateral), sub: "locked behind loans" },
          { k: "Borrowed", v: usd(held.borrowed), sub: "from the desk" },
        ]}
      />

      <H2 id="use">Testnet use</H2>
      {counted ? <Use {...counted} /> : <P>Nothing has been counted yet. This section fills in after the first count of what happened on the contracts.</P>}
    </>
  );
}

function Use({ stats: s, old }: { stats: TestnetStats; old: boolean }) {
  const all = columns(s.byMinute);
  const busy = busiestHour(s.byMinute);
  const others = s.accounts.total - s.accounts.simulated;
  const bots = (x: Share, f: (n: number) => string) => `${f(x.simulated)} from our bots`;
  return (
    <>
      <p className="mt-3 max-w-[44rem] text-[17px] leading-relaxed text-fg-2" data-testid="bot-share">
        <b className="font-semibold text-fg">
          {whole(s.accounts.simulated)} of {whole(s.accounts.total)} accounts are our own test bots.
        </b>{" "}
        We ran them on 24 December 2026 to put the contracts under load, and that test is over. They made {whole(s.transactions.simulated)} of the {whole(s.transactions.total)} transactions.
        {others > 0 && ` The other ${whole(others)} ${others === 1 ? "account is a visitor or one" : "accounts are visitors and some"} of our automated checks.`}
      </p>
      <Figures
        label="Testnet use"
        items={[
          { k: "Accounts", v: whole(s.accounts.total), sub: `${whole(s.accounts.simulated)} are our bots` },
          { k: "Transactions", v: whole(s.transactions.total), sub: bots(s.transactions, whole) },
          { k: "Volume, test dollars", v: fmtUsd(s.volumeUsd.total), sub: bots(s.volumeUsd, fmtUsd) },
        ]}
      />
      {all.cols.length > 0 && <UseOverTime last={lastHour(s.byMinute, s.generatedAt)} all={all} busy={busy} />}

      <h3 className="mt-10 text-[20px] font-semibold tracking-[-0.02em]">What they did</h3>
      <Bars label="Use by action" head={["Action", "Times", "Volume"]} rows={s.byAction.filter((a) => a.count > 0).sort((a, b) => b.count - a.count).map((a) => ({ key: a.action, name: actionName(a.action), count: a.count, usd: a.usd }))} />

      <h3 className="mt-10 text-[20px] font-semibold tracking-[-0.02em]">Where</h3>
      <Bars
        label="Use by contract"
        head={["Contract", "Actions", "Volume"]}
        rows={[...s.byVenue]
          .sort((a, b) => b.count - a.count)
          .map((v) => ({
            key: v.address,
            name: (
              <ExtLink href={contractUrl(v.address)} className="underline decoration-line-2 hover:text-brand">
                {v.name}
              </ExtLink>
            ),
            count: v.count,
            usd: v.usd,
          }))}
      />

      {s.latest.length > 0 && (
        <>
          <h3 className="mt-10 text-[20px] font-semibold tracking-[-0.02em]">Latest transactions</h3>
          <ul className="card mt-5 divide-y divide-line overflow-hidden" aria-label="Latest transactions">
            {s.latest.slice(0, 10).map((x, i) => (
              <li key={`${x.hash}-${i}`}>
                <ExtLink href={txUrl(x.hash)} className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-raised sm:px-6">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{actionName(x.action)}</span>
                    <span className="num block truncate text-[14px] text-fg-2">{shortId(x.account)}</span>
                  </span>
                  <span className="flex-none text-right">
                    <span className="num block font-semibold">{fmtUsd(x.usd)}</span>
                    <span className="block text-[13px] text-fg-3">{fmtAgo(Math.floor(x.t / 1000))}</span>
                  </span>
                </ExtLink>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-6 max-w-[44rem] text-[14px] leading-relaxed text-fg-3">
        Counted {fmtAgo(Math.floor(s.generatedAt / 1000))} from the contracts&apos; own events, ledgers {whole(s.fromLedger)} to {whole(s.toLedger)}.
        {old && " The contracts have been redeployed since, so these figures belong to the earlier ones."}
      </p>
    </>
  );
}

function Figures({ label, items }: { label: string; items: { k: string; v: string; sub: string }[] }) {
  const four = items.length === 4;
  return (
    <dl
      aria-label={label}
      className={`card mt-6 grid divide-line ${four ? "grid-cols-2 max-xl:[&>*:nth-child(-n+2)]:border-b max-xl:[&>*:nth-child(odd)]:border-r xl:grid-cols-4 xl:divide-x" : "max-sm:divide-y sm:grid-cols-3 sm:divide-x"}`}
    >
      {items.map((x) => (
        <div key={x.k} className={`min-w-0 border-line px-5 py-4 sm:block sm:px-7 sm:py-6 ${four ? "" : "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4"}`}>
          <dt className="text-[14px] text-fg-2">{x.k}</dt>
          <dd className={`figure text-[24px] leading-none sm:mt-2.5 sm:text-[28px] ${four ? "mt-2.5" : "col-start-2 row-span-2 row-start-1"}`}>{x.v}</dd>
          <dd className={`text-[13px] text-fg-3 sm:mt-2 ${four ? "mt-2" : "mt-0.5"}`}>{x.sub}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Rows compared by count. The bar sits in the row, so the table is its own legend. */
function Bars({ label, head, rows }: { label: string; head: [string, string, string]; rows: { key: string; name: React.ReactNode; count: number; usd: number; tone?: string }[] }) {
  const most = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="card mt-5 overflow-hidden">
      <table className="table w-full table-fixed text-[15px]" aria-label={label}>
        <thead>
          <tr>
            <th className="w-[40%] !pl-5 sm:w-[30%] sm:!pl-6">{head[0]}</th>
            <th className="max-sm:!text-right">{head[1]}</th>
            <th className="w-[32%] !pr-5 !text-right sm:w-[22%] sm:!pr-6">{head[2]}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="!py-3 !pl-5 font-semibold sm:!pl-6">{r.name}</td>
              <td className="!py-3">
                <span className="flex items-center gap-3 max-sm:justify-end">
                  <span className="flex min-w-0 flex-1 max-sm:hidden" aria-hidden>
                    <span className={`h-3 rounded-r-[4px] ${r.tone ?? "bg-brand"}`} style={{ width: `${(r.count / most) * 100}%` }} />
                  </span>
                  <span className={`num w-14 flex-none text-right font-semibold ${r.count ? "" : "text-fg-3"}`}>{whole(r.count)}</span>
                </span>
              </td>
              <td className="num !py-3 !pr-5 text-right text-fg-2 sm:!pr-6">{fmtUsd(r.usd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
