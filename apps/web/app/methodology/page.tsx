import Link from "next/link";
import { PROTOCOLS } from "@/lib/rater/protocols";
import { WEIGHTS } from "@/lib/rater/score";
import { METHODOLOGY_VERSION } from "@/lib/rater/types";

export const metadata = { title: "Methodology", description: "How Mercury grades Stellar lending markets: six weighted factors, hard caps, and a public record for every protocol.", alternates: { canonical: "/methodology" } };

const FACTORS = [
  { name: "Oracle integrity", weight: WEIGHTS.oracle, measured: "How fresh the pool oracle's price is for each collateral asset, weighted by borrowing power, with a discount for assets that are hard to price from deep markets." },
  { name: "Security and track record", weight: WEIGHTS.security, measured: "Public audits and formal verification, months in production, whether one key runs the pool, and any incident in the last twelve months. Every entry links to its source." },
  { name: "Collateral quality", weight: WEIGHTS.collateral, measured: "Each collateral asset scores by class, from USD stablecoins down to unclassified tokens, minus points for a collateral factor that is aggressive for its class." },
  { name: "Backstop coverage", weight: WEIGHTS.backstop, measured: "First-loss capital net of queued withdrawals, against everything borrowed from the pool. 1% cover scores 40, 5% scores 75, 10% scores 100." },
  { name: "Liquidity", weight: WEIGHTS.liquidity, measured: "USDC utilization: full marks to 70%, falling to 15 at 95%. A small withdrawable balance costs points." },
  { name: "Size", weight: WEIGHTS.scale, measured: "USDC supplied on a log scale from $10K to $50M. Larger markets are harder to move with one trade and give lenders a deeper exit." },
];

const CAPS: [string, string][] = [
  ["Pool frozen or in setup", "D"],
  ["Pool on ice, collateral unpriced, or a price older than 24 hours", "B"],
  ["Less than $25K of USDC supplied", "B"],
  ["Less than $250K supplied, backstop under 0.25%, no backstop, no own audit, protocol incident, or partial data", "BB"],
  ["Less than $1M supplied, backstop under 1%, or the pool itself exploited in the last twelve months", "BBB"],
];

const SCALE: [string, string][] = [
  ["AAA", "90 to 100"],
  ["AA", "80 to 89"],
  ["A", "70 to 79"],
  ["BBB", "60 to 69"],
  ["BB", "50 to 59"],
  ["B", "40 to 49"],
  ["CCC", "below 40"],
  ["D", "frozen or in default"],
];

export default function Methodology() {
  return (
    <div className="mx-auto max-w-[1240px] px-5 pt-10 sm:px-8 lg:pt-14">
      <h1 className="display text-[48px] sm:text-[72px]">Methodology</h1>
      <p className="mt-5 max-w-[40rem] text-[19px] leading-relaxed text-fg-2">
        Version {METHODOLOGY_VERSION}. Each market scores 0 to 100 on six weighted factors. Hard caps then apply, so one serious flaw cannot be
        averaged away. Grades are published onchain with a hash of their inputs, and the{" "}
        <Link href="/api/markets" className="text-fg underline decoration-line-2 hover:text-brand">
          inputs are public
        </Link>
        .
      </p>

      <div className="card mt-10 overflow-x-auto">
        <table className="table w-full min-w-[640px] text-[15px]" aria-label="Scoring factors and weights">
          <thead>
            <tr>
              <th className="!pl-6">Factor</th>
              <th className="!text-right">Weight</th>
              <th className="!pr-6">What it measures</th>
            </tr>
          </thead>
          <tbody>
            {FACTORS.map((f) => (
              <tr key={f.name}>
                <td className="!pl-6 font-semibold">{f.name}</td>
                <td className="num text-right">{f.weight}%</td>
                <td className="!pr-6 text-fg-2">{f.measured}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section className="card p-6 sm:p-7">
          <h2 className="text-[22px] font-bold tracking-[-0.03em]">Hard caps</h2>
          <p className="mt-1 text-[14px] text-fg-2">A market cannot be graded above its lowest cap. Testnet pools skip the size caps.</p>
          <dl className="mt-4 divide-y divide-line">
            {CAPS.map(([reason, cap]) => (
              <div key={reason} className="flex items-center justify-between gap-6 py-3">
                <dt className="text-fg-2">{reason}</dt>
                <dd className="font-bold">{cap}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="card p-6 sm:p-7">
          <h2 className="text-[22px] font-bold tracking-[-0.03em]">Grade scale</h2>
          <p className="mt-1 text-[14px] text-fg-2">BBB and above is investment grade.</p>
          <dl className="mt-4 divide-y divide-line">
            {SCALE.map(([g, range]) => (
              <div key={g} className="flex items-center justify-between gap-6 py-2.5">
                <dt className="font-bold">{g}</dt>
                <dd className="num text-fg-2">{range}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <section className="card mt-6 overflow-x-auto">
        <div className="px-6 pt-6">
          <h2 className="text-[22px] font-bold tracking-[-0.03em]">Protocol records</h2>
          <p className="mt-1 text-[14px] text-fg-2">Inputs to the security factor, reviewed 16 Dec 2026. Each entry links to its source.</p>
        </div>
        <table className="table mt-3 w-full min-w-[760px] text-[15px]" aria-label="Protocol records">
          <thead>
            <tr>
              <th className="!pl-6">Protocol</th>
              <th>Live since</th>
              <th>Audits</th>
              <th className="!pr-6">Incidents</th>
            </tr>
          </thead>
          <tbody>
            {Object.values(PROTOCOLS)
              .filter((p, i, all) => all.findIndex((q) => q.logo === p.logo && q.live === p.live) === i)
              .map((p) => (
                <tr key={p.name}>
                  <td className="!pl-6">
                    <span className="flex items-center gap-2 font-semibold">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.logo} alt="" width={18} height={18} className="logo rounded-xs" />
                      {p.name}
                    </span>
                  </td>
                  <td className="num text-fg-2">{p.live}</td>
                  <td>
                    {p.audits.length ? (
                      p.audits.map((a) => (
                        <a key={a.url} href={a.url} className="block underline decoration-line-2 hover:text-brand">
                          {a.by}, {a.when}
                        </a>
                      ))
                    ) : (
                      <span className="text-bad">None published{p.forkOf ? `. Forks ${p.forkOf}` : ""}</span>
                    )}
                  </td>
                  <td className="!pr-6">
                    {p.incidents.length ? (
                      p.incidents.map((h) => (
                        <a key={h.url} href={h.url} className="block text-fg-2 hover:underline">
                          {h.date}, {h.scope === "pool" ? "one pool" : "protocol"}
                        </a>
                      ))
                    ) : (
                      <span className="text-fg-3">None on record</span>
                    )}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>

      <section className="card mt-6 p-6 sm:p-7">
        <h2 className="text-[22px] font-bold tracking-[-0.03em]">Collateral assets</h2>
        <p className="mt-2 max-w-[44rem] leading-relaxed text-fg-2">
          Tokenized assets use their own methodology with four factors: underlying credit (35%), price integrity (25%), redemption (20%), and
          wrapper and issuer (20%). The grade sets the borrowing limit: AAA 90%, AA 85%, A 75%, BBB 60%, nothing below BBB.
        </p>
      </section>
    </div>
  );
}
