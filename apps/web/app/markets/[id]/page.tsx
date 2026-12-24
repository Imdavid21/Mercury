import { PoolPanel } from "@/components/pool-panel";
import { poolId } from "@/lib/testnet";
import { Info } from "@/components/info";
import { quantumCheck } from "@/lib/rater/quantum";
import Link from "next/link";
import { TIERS } from "@/lib/allocate";
import { notFound } from "next/navigation";
import { GradeMark } from "@/components/grade";
import { Standards } from "@/components/market/standards";
import { RoutePanel } from "@/components/route-panel";
import { RatingCard } from "@/components/rating-card";
import { Spark } from "@/components/ratings-board";
import { ProtocolLogo } from "@/components/protocol-logo";
import { PairIcon, TokenIcon } from "@/components/token-icon";
import { getHistory } from "@/lib/history";
import { GRADES, type CollateralInput } from "@/lib/rater/types";
import { monthsLive, profileFor, recentIncidents } from "@/lib/rater/protocols";
import { displayName, rationale, toRoute, toRow } from "@/lib/board";
import { getLive } from "@/lib/live";
import { explorer, fmtAgo, fmtPct, fmtUsd, shortId } from "@/lib/format";
import { getMarket } from "@/lib/rater/blend";
import { CLASS_LABEL } from "@/lib/rater/classify";
import { backstopCover, controlOf, gradeFromScore, isThin, listedCollateral, noExit, path, statusLabel } from "@/lib/rater/score";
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
      description: `${name} on ${market.inputs.protocol} scores ${market.score} of 100 and is rated ${market.grade}. See where its prices come from, who can change it, and what would raise the grade.`,
      alternates: { canonical: `/markets/${id}` },
    };
  } catch {
    return { title: "Market" };
  }
}

const pct0 = (n: number) => `${Math.round(n * 100)}%`;
const ageOf = (s: number | null) => (s === null ? "Unpriced" : s < 3600 ? `${Math.max(1, Math.round(s / 60))} min` : `${(s / 3600).toFixed(1)} h`);

/** How a collateral asset is priced, in the words of the report. */
function priced(c: CollateralInput) {
  const src = c.priceSource;
  if (!src) return { label: "Not read", sub: "" };
  const jump = src.kind === "fixed" || src.kind === "test" ? "" : src.maxDev === undefined ? "" : src.maxDev === 0 ? "No limit on price jumps" : `Rejects jumps over ${src.maxDev}%`;
  return { label: src.label, sub: jump };
}

export default async function MarketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ market: m, snap }, history, live] = await Promise.all([getMarket(id), getHistory(), getLive().catch(() => null)]);
  if (!m) notFound();
  const series = history.series[m.id] ?? [];
  const profile = profileFor(m.inputs.protocol);

  const i = m.inputs;
  const net = i.network ?? "mainnet";
  const listed = listedCollateral(i.collateral).sort((a, b) => b.suppliedUsd * b.cFactor - a.suppliedUsd * a.cFactor);
  const cover = backstopCover(i);
  const totalPower = listed.reduce((a, c) => a + c.suppliedUsd * c.cFactor, 0);
  const quantum = quantumCheck(i);
  const explorerFor = (cid: string) => (net === "testnet" ? `https://stellar.expert/explorer/testnet/${cid.startsWith("G") ? "account" : "contract"}/${cid}` : explorer(cid));

  const vaults = TIERS.filter((t) => m.gradeIndex >= GRADES.indexOf(t.floor)).map((t) => t.name);
  const incidents = profile ? recentIncidents(profile, i.pool, i.poolName, i.readAt) : [];
  const day = (at: number) => new Date(at * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const steps = path(m);
  const free = gradeFromScore(m.rawScore);
  const binding = steps.filter((x) => x.binding).length;
  const control = controlOf(i);
  const st = m.stress ?? null;
  const fromSnapshot = net === "mainnet" && snap.source === "snapshot";
  const status = statusLabel(i.status);

  return (
    <div className="mx-auto max-w-[1240px] px-4 pt-4 sm:px-8 sm:pt-8 lg:pt-12">
      <nav className="text-[14px] text-fg-2" aria-label="Breadcrumb">
        <Link href="/#markets" className="underline decoration-line-2 hover:text-fg">
          Ratings
        </Link>
      </nav>

      <header className="mt-4 sm:mt-6">
        <div className="flex items-center gap-3 sm:gap-4">
          <span className="max-sm:hidden">
            <PairIcon symbols={toRow(m).symbols} size={44} />
          </span>
          <span className="sm:hidden">
            <PairIcon symbols={toRow(m).symbols} size={30} />
          </span>
          <h1 className="display text-[34px] sm:text-[64px]">{displayName(i.poolName)}</h1>
          <Info label="About this reading">
            <span className="block">
              Read from {net} {fmtAgo(i.readAt)}
              {fromSnapshot ? " and stored with the code, because no mainnet endpoint answered just now." : "."}
            </span>
            <span className="mt-3 block">{vaults.length ? `The grade clears the floor of the ${vaults.join(" and ")} ${vaults.length > 1 ? "vaults" : "vault"}.` : "The grade is under the floor of every Mercury vault."}</span>
          </Info>
        </div>
        <p className="mt-3 flex items-start gap-2 text-[15px] text-fg-2 sm:mt-4 sm:text-[16px] [&>img]:mt-[3px]">
          <ProtocolLogo src={profile?.logo ?? null} name={i.protocol} size={18} />
          <span>
            USDC market on {i.protocol}, Stellar {net}. {status !== "Active" ? `${status}.` : net === "testnet" ? "Open for lending and borrowing." : "Open for lending."}
          </span>
        </p>
        <p className="mt-4 max-w-[44rem] text-[17px] sm:mt-5 sm:text-[19px] leading-relaxed">{rationale(m)}</p>
      </header>

      {net === "mainnet" && live?.routes && (live.ready(m) || (i.protocol.startsWith("Blend") && i.market.suppliedUsd > 0)) && (
        <section className="card mt-6 grid gap-5 p-5 sm:mt-10 sm:gap-8 sm:p-8 lg:grid-cols-[minmax(0,1fr)_420px]" aria-label="Lend here">
          <div>
            <div className="flex items-center gap-3">
              <h2 className="display text-[26px] sm:text-[40px]">{live.ready(m) ? "Lend here" : "Withdraw from here"}</h2>
              <Info label="How this works">
                {live.ready(m)
                  ? `Real USDC, from your wallet straight to the ${i.protocol} pool. Mercury holds nothing and takes no fee. A 10 USDC deposit was simulated ${fmtAgo(live.routes.at)} and went through, and yours is simulated again before you sign.`
                  : "This pool is not taking deposits. If you have USDC in it, you can take it out from here."}
              </Info>
            </div>
          </div>
          <RoutePanel route={toRoute(m, live.ready(m))} />
        </section>
      )}

      {i.pool === poolId() && (
        <section className="card mt-6 grid gap-5 p-5 sm:mt-10 sm:gap-8 sm:p-8 lg:grid-cols-[minmax(0,1fr)_420px]" aria-label="Use this pool">
          <h2 className="display text-[26px] sm:text-[40px]">Lend or borrow here</h2>
          <PoolPanel supplyApy={i.market.supplyApy} borrowApy={i.market.borrowApy} />
        </section>
      )}

      <section className="mt-6 sm:mt-10">
        <RatingCard
          grade={m.grade}
          score={m.score}
          stats={[
            { label: "Supply APY", value: fmtPct(i.market.supplyApy) },
            { label: "USDC supplied", value: fmtUsd(i.market.suppliedUsd) },
            { label: "Utilization", value: fmtPct(i.market.utilization, 1) },
            { label: "Backstop cover", value: i.hasBackstop === false ? "None" : cover === Infinity ? "n/a" : fmtPct(cover, 1) },
            { label: "Borrow APY", value: fmtPct(i.market.borrowApy) },
            { label: "Borrowed", value: fmtUsd(i.market.borrowedUsd) },
            { label: "Withdrawable now", value: fmtUsd(Math.max(0, i.market.suppliedUsd - i.market.borrowedUsd)) },
            { label: "First-loss capital", value: i.hasBackstop === false ? "None" : i.backstopRead === false ? "Not read" : fmtUsd(i.backstop.valueUsd) },
          ]}
          flags={[]}
          factors={m.factors.map((f) => ({
            name: f.name,
            score: f.score,
            weight: f.weight,
            lines: f.lines,
            note: f.note || (f.measured ? "" : "Not scored in this version."),
          }))}
        />
      </section>

      {/* Four cards of very different heights: columns let the browser balance them instead of leaving a void. */}
      <section className="mt-6 lg:columns-2 lg:gap-6 [&>*]:mb-4 sm:[&>*]:mb-6 [&>*]:break-inside-avoid">
          <div className="card p-5 sm:p-7">
            <h2 className="text-[22px] font-bold tracking-[-0.03em]">What would raise this grade</h2>
            <p className="mt-1 text-[14px] leading-relaxed text-fg-2">
              {steps.length === 0
                ? "Nothing holds this market back."
                : binding === 0
                  ? `No cap binds. The weighted score of ${m.rawScore} earns ${m.grade}.`
                  : `The weighted score of ${m.rawScore} would earn ${free}. ${binding > 1 ? "These caps hold it lower, the tightest first." : "One cap holds it lower."}`}
            </p>
            <ol className="mt-4 divide-y divide-line">
              {steps.map((x) => (
                <li key={x.title} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-3.5">
                  <div className="min-w-0">
                    <div className={x.kind === "cap" && !x.binding ? "font-medium text-fg-2" : "font-semibold"}>{x.title}</div>
                    {x.fix && <p className="mt-1 text-[14px] leading-relaxed text-fg-2">{x.fix}</p>}
                  </div>
                  {x.kind === "cap" && (
                    <span className="flex items-start gap-2 whitespace-nowrap pt-0.5 text-[13px] text-fg-3">
                      {x.binding ? "Holds at" : "Would hold at"} <GradeMark grade={x.grade} className="!h-[24px] !min-w-[44px] !text-[12px]" />
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </div>
          <div className="card p-5 sm:p-7">
            <h2 className="text-[22px] font-bold tracking-[-0.03em]">Who can change the pool</h2>
            <p className={`mt-4 text-[26px] font-bold leading-tight tracking-[-0.03em] ${control.kind === "single" ? "text-bad" : control.kind === "unknown" || control.kind === "contract" ? "text-weak" : "text-fg"}`}>{control.label}</p>
            {control.detail && <p className="mt-3 text-[14px] leading-relaxed text-fg-2">{control.detail}</p>}
            <dl className="mt-4 divide-y divide-line">
              {control.timelock ? <Row k="Delay before a change runs" v={`${(control.timelock / 86_400).toFixed(control.timelock % 86_400 ? 1 : 0)} days`} /> : null}
              <Row k="Admin" v={<Ext href={explorerFor(i.admin)}>{shortId(i.admin)}</Ext>} />
            </dl>
          </div>
          <div className="card p-5 sm:p-7">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[22px] font-bold tracking-[-0.03em]">Quantum exposure</h2>
              <Info label="What this checks" href="/docs/methodology#quantum">
                Whether a quantum computer could forge the keys that control this market. It sits beside the grade and does not change it.
              </Info>
            </div>
            <p className={`mt-4 text-[26px] font-bold leading-tight tracking-[-0.03em] ${quantum.status === "fail" ? "text-bad" : quantum.status === "pass" ? "text-fg" : "text-weak"}`}>{quantum.label}</p>
            <p className="mt-3 text-[14px] leading-relaxed text-fg-2">{quantum.detail}</p>
          </div>
          <div className="card p-5 sm:p-7">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[22px] font-bold tracking-[-0.03em]">If collateral gaps down</h2>
              {st && (
                <Info label="How this is worked out" href="/docs/methodology#stress">
                  Worst case: every borrower at the limit against the riskiest collateral, and a fall too fast to liquidate. First-loss capital of {fmtUsd(st.buffer)} stands
                  against a loss of {fmtUsd(st.lossAtHalf)} at a 50% fall. A bound, not a forecast.
                </Info>
              )}
            </div>
            {st ? (
              <>
                <p className={`mt-4 text-[26px] font-bold leading-tight tracking-[-0.03em] ${st.breakEven >= 0.3 ? "text-fg" : st.breakEven >= 0.15 ? "text-weak" : "text-bad"}`}>
                  {st.breakEven >= 1 ? "Covered in full" : `Lenders lose past ${pct0(st.breakEven)}`}
                </p>
                <div className="relative mt-5 h-2 overflow-hidden rounded-full bg-bad/40" aria-hidden>
                  <div className="absolute inset-y-0 left-0 rounded-full bg-good" style={{ width: `${Math.min(100, st.breakEven * 100)}%` }} />
                </div>
                <div className="mt-1.5 flex justify-between text-[12px] text-fg-3" aria-hidden>
                  <span>0%</span>
                  <span>50% fall</span>
                  <span>100%</span>
                </div>
              </>
            ) : (
              <p className="mt-4 text-[15px] leading-relaxed text-fg-2">
                {i.fullData === false
                  ? "Needs collateral data Mercury cannot read for this protocol yet."
                  : i.supplyOnly
                    ? "Borrowing is switched off, so there is no debt for a fall in collateral to uncover."
                    : "Nothing is borrowed against volatile collateral, so a price fall has nothing to uncover."}
              </p>
            )}
          </div>
        {m.standards && <Standards checks={m.standards} />}
      </section>

      <section className="mt-10 sm:mt-14">
        <div className="flex items-center gap-3">
          <h2 className="display text-[26px] sm:text-[40px]">Collateral and prices</h2>
          <Info label="About this table" href="/docs/methodology">
            Every asset the pool accepts is listed, supplied or not, because an attacker can bring the collateral with them. DEX volume is read only where the
            price or a liquidation depends on it.
          </Info>
        </div>
        <p className="mt-3 max-w-[44rem] text-fg-2">
          {i.oracleInfo
            ? `Prices reach the pool through ${i.oracleInfo.label === "Blend oracle aggregator" ? "a Blend oracle aggregator" : i.oracleInfo.label}${i.oracleInfo.maxAge ? `, which hands over nothing older than ${Math.round(i.oracleInfo.maxAge / 60)} minutes` : ""}${i.oracleInfo.minSources ? ` and needs at least ${i.oracleInfo.minSources} sources for each price` : ""}. Mercury reads each asset's source from that contract.`
            : "Mercury could not read how this pool's oracle is built, so sources are not shown."}
        </p>
        {listed.length === 0 ? (
          <p className="mt-4 text-fg-2">No asset in this pool can be borrowed against.</p>
        ) : (
          <div className="card mt-6 overflow-x-auto">
            <table className="table w-full text-[15px] md:min-w-[860px]" aria-label="Collateral in this pool">
              <thead>
                <tr>
                  <th className="!pl-6">Asset</th>
                  <th className="!text-right">Collateral factor</th>
                  <th className="!text-right max-sm:hidden">Supplied</th>
                  <th className="!text-right max-md:hidden">Share of borrowing power</th>
                  <th className="max-sm:hidden">Priced by</th>
                  <th className="!text-right max-md:hidden">Traded on the DEX</th>
                  <th className="!pr-6 !text-right">Price age</th>
                </tr>
              </thead>
              <tbody>
                {listed.map((c) => {
                  const p = priced(c);
                  const thin = isThin(c);
                  return (
                    <tr key={c.asset}>
                      <td className="!pl-6">
                        <span className="flex items-center gap-3">
                          <TokenIcon symbol={c.symbol} size={28} />
                          <span className="flex min-w-0 flex-col leading-tight">
                            <b className="font-semibold">{c.symbol}</b>
                            <span className="mt-0.5 text-[13px] text-fg-2">{CLASS_LABEL[c.cls]}</span>
                          </span>
                        </span>
                      </td>
                      <td className="num text-right">{pct0(c.cFactor)}</td>
                      <td className="num text-right max-sm:hidden">{c.suppliedUsd > 0 ? fmtUsd(c.suppliedUsd) : "None yet"}</td>
                      <td className="num text-right max-md:hidden">{totalPower ? fmtPct((c.suppliedUsd * c.cFactor) / totalPower, 1) : "n/a"}</td>
                      <td className="max-sm:hidden">
                        <span className="flex flex-col leading-tight">
                          <span className={c.priceSource?.kind === "dex" || c.priceSource?.kind === "unknown" ? "text-weak" : ""}>{p.label}</span>
                          {p.sub && <span className={`mt-0.5 text-[13px] ${c.priceSource?.maxDev === 0 ? "text-weak" : "text-fg-2"}`}>{p.sub}</span>}
                        </span>
                      </td>
                      <td className={`num text-right max-md:hidden ${thin || noExit(c) ? "text-bad" : ""}`}>
                        {c.dexVolumeUsd === undefined || c.dexVolumeUsd === null ? <span className="text-fg-3">Not needed</span> : `${fmtUsd(c.dexVolumeUsd)} a day`}
                      </td>
                      <td className={`num !pr-6 text-right ${c.priceAge === null || c.priceAge > 86400 ? "text-bad" : ""}`}>{c.suppliedUsd > 0 || c.priceAge !== null ? ageOf(c.priceAge) : "n/a"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <div className="card p-5 sm:p-7">
          <h2 className="text-[22px] font-bold tracking-[-0.03em]">Protocol record</h2>
          {profile ? (
            <>
              <dl className="mt-3 divide-y divide-line">
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-fg-2">In production</dt>
                  <dd className="text-right font-semibold">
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
                {(profile.facts ?? []).map((f) => (
                  <div key={f.label} className="py-3">
                    <dt className="text-fg-2">{f.label}</dt>
                    <dd className="mt-1.5 text-[15px] leading-relaxed">
                      {f.value}{" "}
                      <ExtLink href={f.url} className="whitespace-nowrap text-[14px] text-fg-2 underline decoration-line-2 hover:text-fg">
                        Source
                      </ExtLink>
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          ) : (
            <p className="mt-3 text-fg-2">No public record on file for this protocol.</p>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <div className="card p-5 sm:p-7">
            <h2 className="text-[22px] font-bold tracking-[-0.03em]">Grades published onchain</h2>
            <p className="mt-1 text-[14px] text-fg-2">
              {series.length > 1
                ? `${series.length} grades, ${day(series[0].at)} to ${day(series[series.length - 1].at)}.`
                : series.length
                  ? "One grade so far."
                  : "The keeper publishes this market's grade to the ratings contract on its next round."}
            </p>
            {series.length > 1 && (
              <div className="mt-6">
                <Spark points={series.map((p) => p.score)} grade={m.grade} width={520} height={90} />
              </div>
            )}
          </div>
          <div className="card p-5 sm:p-7">
            <div className="flex items-center justify-between gap-3">
            <h2 className="text-[22px] font-bold tracking-[-0.03em]">Check it yourself</h2>
            <Info label="How to check the grade" href="/docs/source">
              The grade is a pure function of these inputs. The hash is published with it, so anyone can recompute the grade from the code and compare.
            </Info>
          </div>
            <dl className="mt-3 divide-y divide-line">
              <Row k="Pool" v={<Ext href={explorerFor(i.pool)}>{shortId(i.pool)}</Ext>} />
              {i.oracle && <Row k="Oracle" v={<Ext href={explorerFor(i.oracle)}>{shortId(i.oracle)}</Ext>} />}
              <Row k="Inputs hash" v={<span className="num">{m.inputsHash.slice(0, 12)}…</span>} />
              <Row k="Every input, as JSON" v={<Ext href={`/api/markets/${i.pool}`}>Open</Ext>} />
            </dl>
          </div>
        </div>
      </section>
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <dt className="text-fg-2">{k}</dt>
      <dd className="num text-right font-semibold text-fg">{v}</dd>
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
