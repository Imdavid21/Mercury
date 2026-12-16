import Link from "next/link";
import { notFound } from "next/navigation";
import { ScoreBuild } from "@/components/score-build";
import { RatingCard } from "@/components/rating-card";
import { PairIcon } from "@/components/token-icon";
import { rationale, toRow } from "@/lib/board";
import { explorer, fmtAgo, fmtPct, fmtUsd, shortId } from "@/lib/format";
import { getMarket } from "@/lib/rater/blend";
import { CLASS_LABEL } from "@/lib/rater/classify";
import { activeCollateral, backstopCover, statusLabel } from "@/lib/rater/score";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const { market } = await getMarket(id);
    return { title: market ? `${market.inputs.poolName}, rated ${market.grade}` : "Market" };
  } catch {
    return { title: "Market" };
  }
}

export default async function MarketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { market: m } = await getMarket(id);
  if (!m) notFound();

  const i = m.inputs;
  const net = i.network ?? "mainnet";
  const col = activeCollateral(i.collateral).sort((a, b) => b.suppliedUsd * b.cFactor - a.suppliedUsd * a.cFactor);
  const cover = backstopCover(i);
  const totalPower = col.reduce((a, c) => a + c.suppliedUsd * c.cFactor, 0);
  const explorerFor = (cid: string) =>
    net === "testnet" ? `https://stellar.expert/explorer/testnet/contract/${cid}` : explorer(cid);

  return (
    <div className="mx-auto max-w-[1180px] px-6 pt-10">
      <nav className="text-sm text-slate" aria-label="Breadcrumb">
        <Link href="/#board" className="hover:text-ink">
          Rating board
        </Link>
        <span className="mx-2 text-rule">/</span>
        <span className="text-ink-2">{i.poolName}</span>
      </nav>

      <header className="mt-8">
        <div className="flex items-center gap-4">
          <PairIcon symbols={toRow(m).symbols} size={40} />
          <h1 className="display text-[44px] leading-[1.05] sm:text-[60px]">{i.poolName}</h1>
        </div>
        <p className="mt-3 text-[17px] text-ink-2">
          USDC supply on {i.protocol}, {net}. Pool {statusLabel(i.status).toLowerCase()}.
        </p>
        <p className="mt-4 max-w-[44rem] text-[17px] leading-relaxed text-ink">{rationale(m)}</p>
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
            note: f.lines[0] ? `${f.lines[0].label}: ${f.lines[0].value}` : f.measured ? "" : "Not scored yet",
          }))}
        />
      </section>

      <div className="mt-12 grid gap-14 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">

          <section>
            <h2 className="display text-[30px] leading-tight">How the score is built</h2>
            <p className="mt-1 text-sm text-slate">Methodology v{m.methodology}. Each factor scores 0 to 100 and counts by its weight.</p>
            <div className="mt-6">
              <ScoreBuild m={m} />
            </div>
          </section>

          <section className="mt-14">
            <h2 className="display text-[30px] leading-tight">Factor detail</h2>
            <div className="mt-5 divide-y divide-rule rounded-xl border border-rule bg-white">
              {m.factors.map((f) => (
                <div key={f.key} className="grid gap-4 px-5 py-5 sm:grid-cols-[200px_1fr]">
                  <div>
                    <div className="font-semibold text-ink">{f.name}</div>
                    <div className="num mt-1 text-sm text-slate">
                      {f.score === null ? "Not scored yet" : `${Math.round(f.score)} of 100`}, weight {f.weight}%
                    </div>
                  </div>
                  <div>
                    {f.lines.length > 0 && (
                      <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                        {f.lines.map((l) => (
                          <div key={l.label} className="flex justify-between gap-4 border-b border-rule/60 pb-1.5">
                            <dt className="text-slate">{l.label}</dt>
                            <dd className="num text-right text-ink">{l.value}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    <p className="mt-3 text-sm leading-relaxed text-ink-2">{f.note}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="mt-14">
            <h2 className="display text-[30px] leading-tight">Collateral behind the loans</h2>
            {col.length === 0 ? (
              <p className="mt-4 text-ink-2">No asset in this pool can be borrowed against.</p>
            ) : (
              <div className="mt-5 overflow-x-auto rounded-xl border border-rule bg-white">
                <table className="w-full min-w-[640px] text-[14px]">
                  <thead>
                    <tr className="border-b border-rule text-left text-slate">
                      <th className="px-5 py-3 font-normal">Asset</th>
                      <th className="px-3 py-3 font-normal">Kind</th>
                      <th className="px-3 py-3 text-right font-normal">Collateral factor</th>
                      <th className="px-3 py-3 text-right font-normal">Supplied</th>
                      <th className="px-3 py-3 text-right font-normal">Borrowing power</th>
                      <th className="px-5 py-3 text-right font-normal">Price age</th>
                    </tr>
                  </thead>
                  <tbody>
                    {col.map((c) => (
                      <tr key={c.asset} className="border-b border-rule/60 last:border-0">
                        <td className="px-5 py-3 font-medium">{c.symbol}</td>
                        <td className="px-3 py-3 text-ink-2">{CLASS_LABEL[c.cls]}</td>
                        <td className="num px-3 py-3 text-right">{fmtPct(c.cFactor, 0)}</td>
                        <td className="num px-3 py-3 text-right">{fmtUsd(c.suppliedUsd)}</td>
                        <td className="num px-3 py-3 text-right">
                          {fmtPct(totalPower ? (c.suppliedUsd * c.cFactor) / totalPower : 0, 1)}
                        </td>
                        <td className={`num px-5 py-3 text-right ${c.priceAge === null || c.priceAge > 86400 ? "text-bad" : ""}`}>
                          {c.priceAge === null
                            ? "unpriced"
                            : c.priceAge < 3600
                              ? `${Math.max(1, Math.round(c.priceAge / 60))} min`
                              : `${(c.priceAge / 3600).toFixed(1)} h`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-8 lg:sticky lg:top-24 lg:self-start">
          <Panel title="USDC market">
            <Row k="Supply APY" v={fmtPct(i.market.supplyApy)} />
            <Row k="Borrow APY" v={fmtPct(i.market.borrowApy)} />
            <Row k="Supplied" v={fmtUsd(i.market.suppliedUsd)} />
            <Row k="Borrowed" v={fmtUsd(i.market.borrowedUsd)} />
            <Row k="Max utilization" v={fmtPct(i.market.maxUtilization, 0)} />
          </Panel>
          <Panel title="Whole pool">
            <Row k="Supplied" v={fmtUsd(i.pool_totals.suppliedUsd)} />
            <Row k="Borrowed" v={fmtUsd(i.pool_totals.borrowedUsd)} />
            <Row k="Backstop" v={fmtUsd(i.backstop.valueUsd)} />
            <Row k="Queued to leave" v={fmtPct(i.backstop.q4wShare, 1)} />
          </Panel>
          <Panel title="Contracts">
            <Row k="Pool" v={<Ext href={explorerFor(i.pool)}>{shortId(i.pool)}</Ext>} />
            <Row k="Oracle" v={<Ext href={explorerFor(i.oracle)}>{shortId(i.oracle)}</Ext>} />
            <Row k="Admin" v={<span className="font-mono text-xs">{shortId(i.admin)}</span>} />
          </Panel>
          <Panel title="Rating record">
            <Row k="Inputs read" v={fmtAgo(i.readAt)} />
            <Row k="Inputs hash" v={<span className="font-mono text-xs">{m.inputsHash.slice(0, 12)}…</span>} />
            <p className="pt-1 text-xs leading-relaxed text-slate">
              The hash covers every input on this page. The{" "}
              <Link className="text-indigo underline decoration-indigo/30 hover:decoration-indigo" href={`/api/markets/${i.pool}`}>
                raw inputs
              </Link>{" "}
              let anyone recompute the grade.
            </p>
          </Panel>
          <Panel title="Embed this grade">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/badge/${m.id}`} alt={`Mercury grade ${m.grade}`} height={28} className="h-7" />
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-lg border border-rule bg-white p-2.5 font-mono text-[11px] leading-relaxed text-ink-2">{`<a href="https://mercury-ten-brown.vercel.app/markets/${m.id}"><img src="https://mercury-ten-brown.vercel.app/badge/${m.id}" alt="Mercury grade" height="28"></a>`}</pre>
            <p className="pt-1 text-xs text-slate">The badge always shows the current grade.</p>
          </Panel>
        </aside>
      </div>
    </div>
  );
}


function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 border-b border-ink pb-2 text-[14px] font-semibold">{title}</h3>
      <dl className="space-y-2 text-sm">{children}</dl>
    </section>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-slate">{k}</dt>
      <dd className="num text-ink">{v}</dd>
    </div>
  );
}

function Ext({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} className="font-mono text-xs text-indigo underline decoration-indigo/30 hover:decoration-indigo">
      {children}
    </a>
  );
}
