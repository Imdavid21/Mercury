import Link from "next/link";
import { notFound } from "next/navigation";
import { GradeMark, gradeRule } from "@/components/grade";
import { CLASS_LABEL } from "@/lib/rater/classify";
import { fmtAgo, fmtPct, fmtUsd, explorer, shortId } from "@/lib/format";
import { getMarket } from "@/lib/rater/blend";
import { activeCollateral, statusLabel } from "@/lib/rater/score";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const { market } = await getMarket(id);
    return { title: market ? `${market.inputs.poolName} ${market.grade}` : "Market" };
  } catch {
    return { title: "Market" };
  }
}

export default async function MarketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { market: m } = await getMarket(id);
  if (!m) notFound();

  const i = m.inputs;
  const col = activeCollateral(i.collateral);
  const totalPower = col.reduce((a, c) => a + c.suppliedUsd * c.cFactor, 0);

  return (
    <div className="mx-auto max-w-6xl px-5 pt-10">
      <Link href="/" className="text-sm text-faint transition hover:text-soft">
        All markets
      </Link>

      <div className="mt-6 grid gap-10 lg:grid-cols-[1fr_320px]">
        <div>
          <h1 className="font-serif text-[40px] font-normal leading-tight tracking-[-0.01em] sm:text-[52px]">{i.poolName}</h1>
          <p className="mt-2 text-soft">
            USDC supply market on {i.protocol} · {statusLabel(i.status)}
          </p>

          <div className="mt-8 flex flex-wrap items-end gap-x-10 gap-y-4">
            <GradeMark grade={m.grade} size="xl" />
            <div className="pb-1">
              <div className="num text-2xl font-medium">{m.score}<span className="text-faint"> / 100</span></div>
              <div className="text-sm text-faint">
                Methodology v{m.methodology}
                {m.rawScore !== m.score && <> · weighted score {m.rawScore} before caps</>}
              </div>
            </div>
          </div>

          {m.caps.length > 0 && (
            <div className="mt-8 rounded-[18px] border border-weak/30 bg-weak/[0.04] p-5">
              <h2 className="text-sm font-medium text-weak">Grade capped</h2>
              <ul className="mt-2 space-y-1 text-sm text-soft">
                {m.caps.map((c) => (
                  <li key={c.reason}>
                    {c.reason}. Highest grade allowed: <span className="font-mono text-ink">{c.grade}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <h2 className="mt-14 font-serif text-[30px] font-normal tracking-[-0.01em]">How the score is built</h2>
          <div className="mt-5 divide-y divide-line rounded-[18px] border border-line bg-panel">
            {m.factors.map((f) => (
              <div key={f.key} className="grid gap-4 p-5 sm:grid-cols-[220px_1fr]">
                <div>
                  <div className="font-medium">{f.name}</div>
                  <div className="mt-0.5 text-xs text-faint">Weight {f.weight}%</div>
                  <div className="mt-3 flex items-center gap-3">
                    <div className="h-1.5 w-28 overflow-hidden rounded-full bg-line">
                      {f.score !== null && (
                        <div
                          className={`h-full rounded-full ${f.score >= 70 ? "bg-good" : f.score >= 50 ? "bg-fair" : "bg-weak"}`}
                          style={{ width: `${f.score}%` }}
                        />
                      )}
                    </div>
                    <span className="num text-sm text-soft">{f.score === null ? "not scored" : Math.round(f.score)}</span>
                  </div>
                </div>
                <div>
                  {f.lines.length > 0 && (
                    <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                      {f.lines.map((l) => (
                        <div key={l.label} className="flex justify-between gap-4 border-b border-line/50 pb-1.5">
                          <dt className="text-faint">{l.label}</dt>
                          <dd className="num text-right text-soft">{l.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  <p className="mt-3 text-sm leading-relaxed text-faint">{f.note}</p>
                </div>
              </div>
            ))}
          </div>

          <h2 className="mt-14 font-serif text-[30px] font-normal tracking-[-0.01em]">Collateral backing loans</h2>
          {col.length === 0 ? (
            <p className="mt-4 text-soft">No supplied asset in this pool can be borrowed against.</p>
          ) : (
            <div className="mt-5 overflow-x-auto rounded-[18px] border border-line bg-panel">
              <table className="w-full min-w-[620px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-faint">
                    <th className="px-5 py-3 font-normal">Asset</th>
                    <th className="px-3 py-3 font-normal">Class</th>
                    <th className="px-3 py-3 text-right font-normal">Collateral factor</th>
                    <th className="px-3 py-3 text-right font-normal">Supplied</th>
                    <th className="px-3 py-3 text-right font-normal">Share of borrowing power</th>
                    <th className="px-5 py-3 text-right font-normal">Price age</th>
                  </tr>
                </thead>
                <tbody>
                  {col
                    .sort((a, b) => b.suppliedUsd * b.cFactor - a.suppliedUsd * a.cFactor)
                    .map((c) => (
                      <tr key={c.asset} className="border-b border-line/60 last:border-0">
                        <td className="px-5 py-3 font-medium">{c.symbol}</td>
                        <td className="px-3 py-3 text-soft">{CLASS_LABEL[c.cls]}</td>
                        <td className="num px-3 py-3 text-right text-soft">{fmtPct(c.cFactor, 0)}</td>
                        <td className="num px-3 py-3 text-right text-soft">{fmtUsd(c.suppliedUsd)}</td>
                        <td className="num px-3 py-3 text-right text-soft">
                          {fmtPct(totalPower ? (c.suppliedUsd * c.cFactor) / totalPower : 0, 1)}
                        </td>
                        <td className="num px-5 py-3 text-right text-soft">
                          {c.priceAge === null ? "unpriced" : c.priceAge < 3600 ? `${Math.round(c.priceAge / 60)}m` : `${(c.priceAge / 3600).toFixed(1)}h`}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <aside className="space-y-4 lg:pt-2">
          <Panel title="USDC market">
            <Row k="Supply APY" v={fmtPct(i.market.supplyApy)} />
            <Row k="Borrow APY" v={fmtPct(i.market.borrowApy)} />
            <Row k="Supplied" v={fmtUsd(i.market.suppliedUsd)} />
            <Row k="Borrowed" v={fmtUsd(i.market.borrowedUsd)} />
            <Row k="Utilization" v={fmtPct(i.market.utilization, 1)} />
          </Panel>
          <Panel title="Whole pool">
            <Row k="Supplied" v={fmtUsd(i.pool_totals.suppliedUsd)} />
            <Row k="Borrowed" v={fmtUsd(i.pool_totals.borrowedUsd)} />
            <Row k="Backstop" v={fmtUsd(i.backstop.valueUsd)} />
          </Panel>
          <Panel title="Contracts">
            <Row k="Pool" v={<a className="underline decoration-indigo underline-offset-4 hover:text-ink" href={explorer(i.pool)}>{shortId(i.pool)}</a>} />
            <Row k="Oracle" v={<a className="underline decoration-indigo underline-offset-4 hover:text-ink" href={explorer(i.oracle)}>{shortId(i.oracle)}</a>} />
            <Row k="Admin" v={shortId(i.admin)} />
          </Panel>
          <Panel title="Rating record">
            <Row k="Read" v={fmtAgo(i.readAt)} />
            <Row k="Inputs hash" v={<span className="font-mono text-xs">{m.inputsHash.slice(0, 16)}…</span>} />
            <p className="pt-2 text-xs leading-relaxed text-faint">
              The hash covers every input on this page, so anyone can recompute the score.{" "}
              <Link className="underline decoration-indigo underline-offset-4 hover:text-soft" href={`/api/markets/${i.pool}`}>
                Raw inputs
              </Link>
            </p>
          </Panel>
          <div className={`h-px w-full ${gradeRule(m.grade)} opacity-30`} />
        </aside>
      </div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[18px] border border-line bg-panel p-5">
      <h3 className="mb-3 text-sm font-medium">{title}</h3>
      <dl className="space-y-2 text-sm">{children}</dl>
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-faint">{k}</dt>
      <dd className="num text-soft">{v}</dd>
    </div>
  );
}
