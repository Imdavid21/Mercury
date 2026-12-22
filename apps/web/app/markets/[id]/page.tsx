import Link from "next/link";
import { TIERS } from "@/lib/allocate";
import { notFound } from "next/navigation";
import { RatingCard } from "@/components/rating-card";
import { ProtocolLogo, Spark } from "@/components/ratings-board";
import { PairIcon } from "@/components/token-icon";
import { getHistory } from "@/lib/history";
import { GRADES } from "@/lib/rater/types";
import { monthsLive, profileFor, recentIncidents } from "@/lib/rater/protocols";
import { displayName, rationale, toRow } from "@/lib/board";
import { explorer, fmtPct, fmtUsd, shortId } from "@/lib/format";
import { getMarket } from "@/lib/rater/blend";
import { CLASS_LABEL } from "@/lib/rater/classify";
import { activeCollateral, backstopCover } from "@/lib/rater/score";
import { ExtLink } from "@/components/ext-link";

/** Rebuilt at most once a minute; the mainnet snapshot underneath is shared and refreshed every five. */
export const revalidate = 60;
/** No pages are built ahead; each is built on first visit, then cached like the rest. */
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const { market } = await getMarket(id);
    if (!market) return { title: "Market" };
    const name = displayName(market.inputs.poolName);
    return {
      title: `${name}, rated ${market.grade}`,
      description: `${name} on ${market.inputs.protocol } scores ${market.score} of 100 and is rated ${market.grade}. See the six factors, caps and every published rating.`,
      alternates: { canonical: `/markets/${id}` },
    };
  } catch {
    return { title: "Market" };
  }
}

export default async function MarketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ market: m }, history] = await Promise.all([getMarket(id), getHistory()]);
  if (!m) notFound();
  const series = history.series[m.id] ?? [];
  const profile = profileFor(m.inputs.protocol);

  const i = m.inputs;
  const net = i.network ?? "mainnet";
  const col = activeCollateral(i.collateral).sort((a, b) => b.suppliedUsd * b.cFactor - a.suppliedUsd * a.cFactor);
  const cover = backstopCover(i);
  const totalPower = col.reduce((a, c) => a + c.suppliedUsd * c.cFactor, 0);
  const explorerFor = (cid: string) =>
    net === "testnet" ? `https://stellar.expert/explorer/testnet/contract/${cid}` : explorer(cid);

  const vaults = TIERS.filter((t) => m.gradeIndex >= GRADES.indexOf(t.floor)).map((t) => t.name);
  // The lede names the cap that binds. The card lists caps only when there is more than one.
  const flags = m.caps.length > 1 ? m.caps.map((c) => `${c.reason}, capped at ${c.grade}`) : [];
  const incidents = profile ? recentIncidents(profile, i.pool, i.poolName, i.readAt) : [];
  const day = (at: number) => new Date(at * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

  return (
    <div className="mx-auto max-w-[1240px] px-5 pt-8 sm:px-8 lg:pt-12">
      <nav className="text-[14px] text-fg-2" aria-label="Breadcrumb">
        <Link href="/#markets" className="underline decoration-line-2 hover:text-fg">
          Ratings
        </Link>
      </nav>

      <header className="mt-6">
        <div className="flex items-center gap-4">
          <PairIcon symbols={toRow(m).symbols} size={44} />
          <h1 className="display text-[40px] sm:text-[64px]">{displayName(i.poolName)}</h1>
        </div>
        <p className="mt-4 flex items-center gap-2 text-fg-2">
          <ProtocolLogo src={profile?.logo ?? null} name={i.protocol} size={18} />
          USDC market on {i.protocol}, Stellar {net}
        </p>
        <p className="mt-5 max-w-[44rem] text-[19px] leading-relaxed">{rationale(m)}</p>
        <p className="mt-3 text-fg-2">
          {vaults.length ? (
            <>
              The {vaults.join(" and ")} {vaults.length > 1 ? "vaults" : "vault"} can lend here.{" "}
              <Link href="/earn" className="font-semibold text-fg underline decoration-line-2 hover:text-brand">
                Open Earn
              </Link>
            </>
          ) : (
            "No Mercury vault can lend here at this grade."
          )}
        </p>
      </header>

      <section className="mt-10">
        <RatingCard
          grade={m.grade}
          score={m.score}
          stats={[
            { label: "Supply APY", value: fmtPct(i.market.supplyApy) },
            { label: "USDC supplied", value: fmtUsd(i.market.suppliedUsd) },
            { label: "Utilization", value: fmtPct(i.market.utilization, 1) },
            { label: "Backstop cover", value: cover === Infinity ? "n/a" : fmtPct(cover, 1) },
          ]}
          flags={flags}
          factors={m.factors.map((f) => ({
            name: f.name,
            score: f.score,
            weight: f.weight,
            note: f.lines.slice(0, 2).map((l) => `${l.label}: ${l.value}`).join("; ") || (f.measured ? "" : "Not scored in this version"),
          }))}
        />
      </section>

      <section className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="card p-6 sm:p-7">
          <h2 className="text-[22px] font-bold tracking-[-0.03em]">Score history</h2>
          <p className="mt-1 text-[14px] text-fg-2">
            {series.length > 1
              ? `${series.length} grades published onchain, ${day(series[0].at)} to ${day(series[series.length - 1].at)}`
              : series.length
                ? "One grade published onchain so far."
                : "Publishes on the keeper's next round."}
          </p>
          {series.length > 1 && (
            <div className="mt-6">
              <Spark points={series.map((p) => p.score)} grade={m.grade} width={520} height={90} />
            </div>
          )}
        </div>
        <div className="card p-6 sm:p-7">
          <h2 className="text-[22px] font-bold tracking-[-0.03em]">Protocol record</h2>
          {profile ? (
            <dl className="mt-3 divide-y divide-line">
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-fg-2">In production</dt>
                <dd className="font-semibold">
                  {Math.floor(monthsLive(profile, i.readAt))} months{profile.forkOf ? `, forks ${profile.forkOf}` : ""}
                </dd>
              </div>
              <div className="py-3">
                <dt className="text-fg-2">Audits</dt>
                <dd className="mt-1.5 flex flex-col gap-1">
                  {profile.audits.length ? (
                    profile.audits.map((a) => (
                      <ExtLink key={a.url} href={a.url} className="underline decoration-line-2 hover:text-brand">
                        {a.by}, {a.when}
                      </ExtLink>
                    ))
                  ) : (
                    <span className="text-bad">None published</span>
                  )}
                </dd>
              </div>
              <div className="py-3">
                <dt className="text-fg-2">Incidents, last 12 months</dt>
                <dd className="mt-1.5 flex flex-col gap-1">
                  {incidents.length ? (
                    incidents.map((h) => (
                      <ExtLink key={h.url} href={h.url} className="text-bad underline decoration-line-2">
                        {h.date}: {h.summary}
                      </ExtLink>
                    ))
                  ) : (
                    <span className="font-semibold">None</span>
                  )}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-3 text-fg-2">No public record on file for this protocol.</p>
          )}
        </div>
      </section>

      <section className="mt-14">
        <h2 className="display text-[32px] sm:text-[40px]">Collateral</h2>
        {col.length === 0 ? (
          <p className="mt-4 text-fg-2">No asset in this pool can be borrowed against.</p>
        ) : (
          <div className="card mt-6 overflow-x-auto">
            <table className="table w-full text-[15px] sm:min-w-[560px]" aria-label="Collateral in this pool">
              <thead>
                <tr>
                  <th className="!pl-6">Asset</th>
                  <th className="!text-right">Collateral factor</th>
                  <th className="!text-right max-sm:hidden">Supplied</th>
                  <th className="!text-right max-sm:hidden">Borrowing power</th>
                  <th className="!pr-6 !text-right">Price age</th>
                </tr>
              </thead>
              <tbody>
                {col.map((c) => (
                  <tr key={c.asset}>
                    <td className="!pl-6">
                      <span className="font-semibold">{c.symbol}</span>
                      <span className="ml-2 text-fg-2 max-sm:hidden">{CLASS_LABEL[c.cls]}</span>
                    </td>
                    <td className="num text-right">{fmtPct(c.cFactor, 0)}</td>
                    <td className="num text-right max-sm:hidden">{fmtUsd(c.suppliedUsd)}</td>
                    <td className="num text-right max-sm:hidden">{fmtPct(totalPower ? (c.suppliedUsd * c.cFactor) / totalPower : 0, 1)}</td>
                    <td className={`num !pr-6 text-right ${c.priceAge === null || c.priceAge > 86400 ? "text-bad" : ""}`}>
                      {c.priceAge === null ? "unpriced" : c.priceAge < 3600 ? `${Math.max(1, Math.round(c.priceAge / 60))} min` : `${(c.priceAge / 3600).toFixed(1)} h`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-6 grid gap-6 sm:grid-cols-2">
        <Panel title="Market">
          <Row k="Borrow APY" v={fmtPct(i.market.borrowApy)} />
          <Row k="Borrowed" v={fmtUsd(i.market.borrowedUsd)} />
          <Row k="Max utilization" v={fmtPct(i.market.maxUtilization, 0)} />
          <Row k="Backstop" v={fmtUsd(i.backstop.valueUsd)} />
        </Panel>
        <Panel title="Verify">
          <Row k="Pool" v={<Ext href={explorerFor(i.pool)}>{shortId(i.pool)}</Ext>} />
          {i.oracle && <Row k="Oracle" v={<Ext href={explorerFor(i.oracle)}>{shortId(i.oracle)}</Ext>} />}
          <Row k="Inputs hash" v={<span className="num">{m.inputsHash.slice(0, 12)}…</span>} />
          <Row k="Raw inputs" v={<Ext href={`/api/markets/${i.pool}`}>Download</Ext>} />
        </Panel>
      </section>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card p-6 sm:p-7">
      <h2 className="text-[22px] font-bold tracking-[-0.03em]">{title}</h2>
      <dl className="mt-3 divide-y divide-line">{children}</dl>
    </section>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <dt className="text-fg-2">{k}</dt>
      <dd className="num font-semibold text-fg">{v}</dd>
    </div>
  );
}

function Ext({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <ExtLink href={href} className="num underline decoration-line-2 hover:text-brand">
      {children}
    </ExtLink>
  );
}
