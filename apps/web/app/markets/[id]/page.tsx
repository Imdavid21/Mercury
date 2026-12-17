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

  return (
    <div className="mx-auto max-w-[1240px] px-5 pt-10 sm:px-8">
      <nav className="text-sm text-fg-3" aria-label="Breadcrumb">
        <Link href="/#markets" className="hover:text-fg">
          Markets
        </Link>
        <span className="mx-2 text-fg-3">/</span>
        <span className="text-fg-2">{displayName(i.poolName)}</span>
      </nav>

      <header className="mt-8">
        <div className="flex items-center gap-4">
          <PairIcon symbols={toRow(m).symbols} size={40} />
          <h1 className="display text-[36px] sm:text-[48px]">{displayName(i.poolName)}</h1>
        </div>
        <p className="mt-2 flex items-center gap-2 text-fg-2">
          <ProtocolLogo src={profile?.logo ?? null} name={i.protocol} size={18} />
          USDC supply market on {i.protocol}, Stellar {net}
        </p>
        <p className="mt-4 max-w-[44rem] text-[17px] leading-relaxed text-fg-2">{rationale(m)}</p>
        <p className="mt-3 text-[14px] text-fg-2">
          {(() => {
            const ok = TIERS.filter((t) => m.gradeIndex >= GRADES.indexOf(t.floor)).map((t) => t.name);
            return ok.length ? (
              <>
                The {ok.join(" and ")} {ok.length > 1 ? "vaults" : "vault"} may lend here.{" "}
                <Link href="/earn" className="font-medium text-brand hover:underline">
                  Open Earn
                </Link>
              </>
            ) : (
              "No Mercury vault may lend here at this grade."
            );
          })()}
        </p>
      </header>

      <section className="mt-8">
        <RatingCard
          grade={m.grade}
          score={m.score}
          rawScore={m.rawScore}
          stats={[
            { label: "supply APY", value: fmtPct(i.market.supplyApy) },
            { label: "USDC supplied", value: fmtUsd(i.market.suppliedUsd) },
            { label: "utilization", value: fmtPct(i.market.utilization, 1) },
            { label: "backstop cover", value: cover === Infinity ? "no borrowing" : fmtPct(cover, 1) },
          ]}
          flags={m.caps.map((c) => `${c.reason}, capped at ${c.grade}`)}
          factors={m.factors.map((f) => ({
            name: f.name,
            score: f.score,
            weight: f.weight,
            note: f.lines.slice(0, 2).map((l) => `${l.label}: ${l.value}`).join("; ") || (f.measured ? "" : "Not scored in this version"),
          }))}
        />
      </section>

      <section className="mt-10 grid gap-4 lg:grid-cols-2">
        <div className="card p-6">
          <h2 className="text-[17px] font-semibold">Score history</h2>
          <p className="mt-1 text-[13px] text-fg-3">Every grade the keeper published to the ratings contract, from the chain&apos;s event log.</p>
          <div className="mt-5">
            {series.length > 1 ? (
              <Spark points={series.map((p) => p.score)} grade={m.grade} width={520} height={90} />
            ) : (
              <p className="text-[14px] text-fg-2">{series.length ? "One published grade so far." : "Published on the keeper's next round."}</p>
            )}
          </div>
          {series.length > 1 && (
            <div className="num mt-1 flex justify-between text-[13px] text-fg-3">
              <span>{new Date(series[0].at * 1000).toUTCString().slice(5, 22)}</span>
              <span>{new Date(series[series.length - 1].at * 1000).toUTCString().slice(5, 22)} UTC</span>
            </div>
          )}
          {series.length > 0 && (
            <p className="num mt-3 text-[13px] text-fg-3">
              {series.length} publications since {new Date(series[0].at * 1000).toUTCString().slice(5, 22)} UTC
            </p>
          )}
        </div>
        <div className="card p-6">
          <h2 className="text-[17px] font-semibold">Protocol record</h2>
          {profile ? (
            <dl className="mt-3 divide-y divide-line text-[14px]">
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-fg-3">In production</dt>
                <dd>{Math.floor(monthsLive(profile, i.readAt))} months{profile.forkOf ? `, forks ${profile.forkOf}` : ""}</dd>
              </div>
              <div className="py-2">
                <dt className="text-fg-3">Audits</dt>
                <dd className="mt-1 flex flex-col gap-1">
                  {profile.audits.length ? (
                    profile.audits.map((a) => (
                      <a key={a.url} href={a.url} className="text-brand hover:underline">
                        {a.by}, {a.when}
                      </a>
                    ))
                  ) : (
                    <span className="text-bad">None published</span>
                  )}
                </dd>
              </div>
              <div className="py-2">
                <dt className="text-fg-3">Incidents in the last 12 months</dt>
                <dd className="mt-1 flex flex-col gap-1">
                  {recentIncidents(profile, i.pool, i.poolName, i.readAt).length ? (
                    recentIncidents(profile, i.pool, i.poolName, i.readAt).map((h) => (
                      <a key={h.url} href={h.url} className="text-fg hover:underline">
                        {h.date}: {h.summary}
                      </a>
                    ))
                  ) : (
                    <span>None</span>
                  )}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-3 text-[14px] text-fg-2">No public record on file for this protocol.</p>
          )}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-[22px] font-semibold tracking-[-0.01em]">Collateral</h2>
        {col.length === 0 ? (
          <p className="mt-4 text-fg-2">No asset in this pool can be borrowed against.</p>
        ) : (
          <div className="mt-4 overflow-x-auto card">
            <table className="table w-full min-w-[560px] text-[14px]" aria-label="Collateral in this pool">
              <thead>
                <tr>
                  <th className="px-5 py-3 font-normal">Asset</th>
                  <th className="px-3 py-3 text-right font-normal">Collateral factor</th>
                  <th className="px-3 py-3 text-right font-normal">Supplied</th>
                  <th className="px-3 py-3 text-right font-normal">Borrowing power</th>
                  <th className="px-5 py-3 text-right font-normal">Price age</th>
                </tr>
              </thead>
              <tbody>
                {col.map((c) => (
                  <tr key={c.asset}>
                    <td className="px-5 py-3">
                      <span className="font-medium">{c.symbol}</span>
                      <span className="ml-2 text-fg-3">{CLASS_LABEL[c.cls]}</span>
                    </td>
                    <td className="num px-3 py-3 text-right">{fmtPct(c.cFactor, 0)}</td>
                    <td className="num px-3 py-3 text-right">{fmtUsd(c.suppliedUsd)}</td>
                    <td className="num px-3 py-3 text-right">{fmtPct(totalPower ? (c.suppliedUsd * c.cFactor) / totalPower : 0, 1)}</td>
                    <td className={`num px-5 py-3 text-right ${c.priceAge === null || c.priceAge > 86400 ? "text-bad" : ""}`}>
                      {c.priceAge === null ? "unpriced" : c.priceAge < 3600 ? `${Math.max(1, Math.round(c.priceAge / 60))} min` : `${(c.priceAge / 3600).toFixed(1)} h`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-10 grid gap-4 sm:grid-cols-2">
        <Panel title="Market">
          <Row k="Borrow APY" v={fmtPct(i.market.borrowApy)} />
          <Row k="Borrowed" v={fmtUsd(i.market.borrowedUsd)} />
          <Row k="Max utilization" v={fmtPct(i.market.maxUtilization, 0)} />
          <Row k="Backstop" v={fmtUsd(i.backstop.valueUsd)} />
        </Panel>
        <Panel title="Verify">
          <Row k="Pool" v={<Ext href={explorerFor(i.pool)}>{shortId(i.pool)}</Ext>} />
          {i.oracle && <Row k="Oracle" v={<Ext href={explorerFor(i.oracle)}>{shortId(i.oracle)}</Ext>} />}
          <Row k="Inputs hash" v={<span className="num text-[13px]">{m.inputsHash.slice(0, 12)}…</span>} />
          <Row k="Raw inputs" v={<Ext href={`/api/markets/${i.pool}`}>Download inputs</Ext>} />
        </Panel>
      </section>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card p-6">
      <h3 className="mb-3 text-[17px] font-semibold">{title}</h3>
      <dl className="space-y-2 text-[14px]">{children}</dl>
    </section>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-fg-3">{k}</dt>
      <dd className="num text-fg">{v}</dd>
    </div>
  );
}

function Ext({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <ExtLink href={href} className="num text-[13px] text-brand hover:underline">
      {children}
    </ExtLink>
  );
}
