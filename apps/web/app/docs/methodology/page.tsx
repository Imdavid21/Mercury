import Link from "next/link";
import { ExtLink } from "@/components/ext-link";
import { GradeMark } from "@/components/grade";
import { Replay } from "@/components/home/replay";
import { ASSET_METHODOLOGY, ASSET_WEIGHTS, LTV_BPS } from "@/lib/assets/score";
import { PROTOCOLS, PROTOCOLS_REVIEWED } from "@/lib/rater/protocols";
import {
  CONTROL_PENALTY,
  GRADE_FLOOR,
  MIN_BACKSTOP_COVER,
  NO_EXIT_PENALTY,
  SDF_BUFFER_BENCHMARK,
  SDF_STANDARDS_URL,
  SIZE_GATES,
  SOURCE_NAME,
  SOURCE_QUALITY,
  THIN_MARKET_SHARE,
  THIN_MARKET_USD,
  WEIGHTS,
} from "@/lib/rater/score";
import { GRADES, METHODOLOGY_VERSION, type Grade, type PriceSourceKind } from "@/lib/rater/types";
import { TESTNET } from "@/lib/testnet";

export const metadata = {
  title: "Methodology",
  description: "How Mercury grades Stellar lending markets: six weighted factors, hard caps, where prices come from, who can change a pool, and a check against SDF's security standards.",
  alternates: { canonical: "/docs/methodology" },
};

const REPO = "https://github.com/Imdavid21/Mercury";
const pct = (n: number, d = 0) => `${(n * 100).toFixed(d)}%`;
/** Round thresholds read better without decimals: $50K, $1M. */
const round = (n: number) => (n >= 1e6 ? `$${n / 1e6}M` : `$${n / 1e3}K`);

const FACTORS: { name: string; weight: number; measured: string }[] = [
  {
    name: "Oracle integrity",
    weight: WEIGHTS.oracle,
    measured:
      "For each collateral asset, how fresh the pool's price is and where that price comes from, read from the oracle contract. Weighted by borrowing power.",
  },
  {
    name: "Security and track record",
    weight: WEIGHTS.security,
    measured: `Published audits and formal verification, months in production, who holds the admin role, and any incident in the last twelve months. A pool one key can change loses ${CONTROL_PENALTY.single} points.`,
  },
  {
    name: "Collateral quality",
    weight: WEIGHTS.collateral,
    measured: `Each asset scores by class, minus points for a collateral factor that is aggressive for its class, and minus ${NO_EXIT_PENALTY} when a tokenized asset has not traded on the Stellar DEX in a week.`,
  },
  {
    name: "Backstop coverage",
    weight: WEIGHTS.backstop,
    measured: `First-loss capital net of queued withdrawals, against everything borrowed from the pool. ${pct(MIN_BACKSTOP_COVER)} scores 40, ${pct(SDF_BUFFER_BENCHMARK)} scores 80, 10% scores 100.`,
  },
  { name: "Liquidity", weight: WEIGHTS.liquidity, measured: "USDC utilization: full marks to 70%, falling to 15 at 95%. A small withdrawable balance costs points." },
  { name: "Size", weight: WEIGHTS.scale, measured: "USDC supplied on a log scale from $10K to $50M. A larger market is harder to move with one trade and gives lenders a deeper exit." },
];

const CAPS: [string, Grade][] = [
  ["Pool frozen or still in setup", "D"],
  ["Pool on ice, a collateral asset unpriced, or a price older than 24 hours", "B"],
  [`A collateral asset priced from Stellar DEX trades that trades under ${round(THIN_MARKET_USD)} a day there`, "B"],
  [`Under ${round(SIZE_GATES[0].usd)} of USDC supplied`, SIZE_GATES[0].grade],
  [`Under ${round(SIZE_GATES[1].usd)} supplied, backstop under ${pct(MIN_BACKSTOP_COVER / 4, 2)} of borrowing, or no backstop at all`, "BB"],
  ["No audit of its own, a protocol incident in the last twelve months, or a market its protocol has not listed as official", "BB"],
  ["A protocol whose oracle and collateral Mercury cannot yet read from chain", "BB"],
  [`Under ${round(SIZE_GATES[2].usd)} supplied, backstop under ${pct(MIN_BACKSTOP_COVER)} of borrowing, or the pool itself exploited in the last twelve months`, "BBB"],
  ["Collateral priced by a test feed", "A"],
];

const SOURCES: { kind: PriceSourceKind; what: string }[] = [
  { kind: "exchanges", what: "A volume-weighted price built from several centralized and decentralized exchanges." },
  { kind: "median", what: "The middle of three or more independent sources, so one bad source cannot move it." },
  { kind: "fx", what: "Fiat exchange rates from foreign-exchange providers." },
  { kind: "dex", what: "Trades on the Stellar DEX alone. Sound for XLM. For anything else Mercury measures how much of it trades there." },
  { kind: "fixed", what: "The pool's oracle returns 1.00 whatever the market says. Acceptable for a dollar stablecoin, weak for anything else." },
  { kind: "test", what: "One price set by one key. Testnet only." },
  { kind: "unknown", what: "A contract Mercury could not identify from the public list of Stellar oracle providers." },
];

const CONTROL: { label: string; how: string; cost: number }[] = [
  { label: "Locked", how: "The admin account has no signer with enough weight to act, so nobody can change the pool.", cost: CONTROL_PENALTY.locked },
  { label: "Multisig", how: "The admin account needs several signers. Mercury reports the threshold and the signer count, such as 4 of 7.", cost: CONTROL_PENALTY.multisig },
  { label: "DAO with a timelock", how: "A governor contract executes votes after a delay that Mercury reads from its settings.", cost: CONTROL_PENALTY.dao },
  { label: "Contract, owner not resolved", how: "The admin is a contract whose owner Mercury could not follow to keys.", cost: CONTROL_PENALTY.contract },
  { label: "Single key", how: "One signature changes the pool's oracle, collateral factors and status.", cost: CONTROL_PENALTY.single },
];

const STANDARDS: { title: string; met: string; reads: string }[] = [
  {
    title: "First-loss capital",
    reads: "The pool's backstop, net of queued withdrawals, against what the pool has lent.",
    met: `${pct(SDF_BUFFER_BENCHMARK)} or more. Partly met from ${pct(MIN_BACKSTOP_COVER)}.`,
  },
  {
    title: "Oracle design",
    reads: "The source of every collateral price and the largest jump the oracle accepts between two readings.",
    met: "Every price from an exchange feed, a median or a fiat feed, and none set to accept a jump of any size. Not met when a DEX-priced asset is thin.",
  },
  { title: "Stress resilience", reads: "The largest sudden fall in volatile collateral the first-loss capital absorbs, with every borrower at the limit.", met: "30% or more. Partly met from 15%." },
  { title: "Concentration", reads: "The share of borrowing power carried by the largest volatile asset.", met: "60% or less. Partly met up to 90%." },
  { title: "Privileged roles", reads: "The admin address, followed down to signers, thresholds and timelocks.", met: "A multisig, a DAO with a timelock, or a locked admin. Not met for a single key." },
  { title: "Published audits", reads: "The protocol's public audit reports, each linked.", met: "At least one audit of its own code. Partly met for an unaudited fork of audited code." },
  { title: "Incident history", reads: "Incidents in the last twelve months, each linked to a post-mortem.", met: "None in twelve months." },
];

const QUANTUM = [
  ["Exposed", "The admin is a classic account. Its key can be derived from its address."],
  ["Can migrate", "The admin is a contract. A contract can check a post-quantum signature, though Mercury has not seen one do so yet."],
  ["No key to break", "No key can sign for the admin role."],
  ["Not readable", "The admin is a contract Mercury does not recognise, or was not read."],
];

const LIMITS: string[] = [
  "Grades are published by one keeper key. On testnet that key also holds the admin role of every Mercury contract. A raise waits an hour before it takes effect, which bounds what a stolen key can do, but it does not remove the trust.",
  "Audits, incidents and launch dates cannot be read from chain. They are kept in a reviewed file in the repository and each entry links to its source.",
  "Mercury does not read the oracle and collateral of Peridot, Alula, Slender or BLNT V3 yet. Their markets are scored on what can be read and held at BB.",
  "DEX volume comes from Horizon trade aggregations over seven days. A market that was deep last week and empty today is caught on the next read, not before.",
  "The stress figure is a bound with every borrower at the limit and no liquidations. It ranks markets. It does not forecast a loss.",
];

export default function Methodology() {
  const delay = TESTNET.params?.upgradeDelay ?? 3_600;
  const reviewed = new Date(`${PROTOCOLS_REVIEWED}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return (
    <div>
      <h1 className="display text-[44px] sm:text-[60px]">Methodology</h1>
      <p className="mt-5 max-w-[42rem] text-[19px] leading-relaxed text-fg-2">
        Version {METHODOLOGY_VERSION}. A grade is a pure function of data anyone can read. Each market scores 0 to 100 on six weighted factors, then hard caps
        apply, so one serious flaw cannot be averaged away. The grade is published to a contract with a hash of its inputs, and the{" "}
        <Link href="/docs/api" className="text-fg underline decoration-line-2 hover:text-brand">
          inputs are public
        </Link>
        .
      </p>

      <ol className="card mt-10 grid divide-line max-md:divide-y md:grid-cols-4 md:divide-x">
        {[
          ["Read", "Every round reads each pool, its oracle contract, its admin account and seven days of DEX trades from Stellar mainnet."],
          ["Score", "Six factors, each 0 to 100, weighted into one number. The scoring code is a single file with no network access."],
          ["Cap", "Hard caps hold the grade down for flaws a good average would hide. Each cap says what would lift it."],
          ["Publish", `The grade, the score and a hash of the inputs go to the ratings contract. A cut applies at once. A raise waits ${Math.round(delay / 60)} minutes.`],
        ].map(([title, body], k) => (
          <li key={title} className="px-6 py-6 sm:px-7">
            <div className="flex items-baseline gap-3">
              <span className="figure text-[15px] text-fg-3">{k + 1}</span>
              <h2 className="text-[19px] font-bold tracking-[-0.02em]">{title}</h2>
            </div>
            <p className="mt-2.5 text-[15px] leading-relaxed text-fg-2">{body}</p>
          </li>
        ))}
      </ol>

      <div className="card mt-6 overflow-x-auto">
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
                <td className="!pr-6 leading-relaxed text-fg-2">{f.measured}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section className="card p-6 sm:p-7">
          <h2 className="text-[22px] font-bold tracking-[-0.03em]">Hard caps</h2>
          <p className="mt-1 text-[14px] leading-relaxed text-fg-2">
            A market cannot be graded above its lowest cap. Every market report lists the caps that bind and what would lift each one. Testnet pools skip the size
            caps.
          </p>
          <dl className="mt-4 divide-y divide-line">
            {CAPS.map(([reason, cap]) => (
              <div key={reason} className="flex items-center justify-between gap-6 py-3">
                <dt className="leading-relaxed text-fg-2">{reason}</dt>
                <dd>
                  <GradeMark grade={cap} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="card p-6 sm:p-7">
          <h2 className="text-[22px] font-bold tracking-[-0.03em]">Grade scale</h2>
          <p className="mt-1 text-[14px] text-fg-2">BBB and above is investment grade.</p>
          <dl className="mt-4 divide-y divide-line">
            {GRADES.slice()
              .reverse()
              .map((g) => (
                <div key={g} className="flex items-center justify-between gap-6 py-2.5">
                  <dt>
                    <GradeMark grade={g} />
                  </dt>
                  <dd className="num text-fg-2">
                    {g === "D" ? "frozen or in setup" : g === "CCC" ? `below ${GRADE_FLOOR.B}` : g === "AAA" ? `${GRADE_FLOOR.AAA} to 100` : `${GRADE_FLOOR[g]} to ${GRADE_FLOOR[GRADES[GRADES.indexOf(g) + 1]] - 1}`}
                  </dd>
                </div>
              ))}
          </dl>
        </section>
      </div>

      <h2 id="oracle-sources" className="display mt-16 scroll-mt-24 text-[32px] sm:text-[40px]">
        Where a price comes from
      </h2>
      <p className="mt-3 max-w-[44rem] leading-relaxed text-fg-2">
        A fresh price can still be a wrong one. Mercury opens the pool&apos;s oracle contract, finds the feed behind each collateral asset, and matches that feed
        against the{" "}
        <ExtLink href="https://developers.stellar.org/docs/data/oracles/oracle-providers" className="text-fg underline decoration-line-2 hover:text-brand">
          oracle providers Stellar documents
        </ExtLink>
        . The freshness score of each price is multiplied by how far its source can be trusted.
      </p>
      <div className="card mt-6 overflow-x-auto">
        <table className="table w-full min-w-[640px] text-[15px]" aria-label="Price sources and how far each is trusted">
          <thead>
            <tr>
              <th className="!pl-6">Source</th>
              <th className="!text-right">Trust</th>
              <th className="!pr-6">What it is</th>
            </tr>
          </thead>
          <tbody>
            {SOURCES.map((s) => (
              <tr key={s.kind}>
                <td className="!pl-6 font-semibold">{SOURCE_NAME[s.kind]}</td>
                <td className="num text-right">{pct(SOURCE_QUALITY[s.kind])}</td>
                <td className="!pr-6 leading-relaxed text-fg-2">{s.what}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section id="thin-markets" className="card mt-6 scroll-mt-24 p-6 sm:p-7">
        <h2 className="text-[22px] font-bold tracking-[-0.03em]">The thin-market rule</h2>
        <p className="mt-2 max-w-[48rem] leading-relaxed text-fg-2">
          When a collateral asset other than XLM is priced from Stellar DEX trades, Mercury reads its trading volume against USDC and XLM over the last seven days.
          If it trades under {round(THIN_MARKET_USD)} a day, or under {pct(THIN_MARKET_SHARE)} of the borrowing it backs, one order can set its price. The market
          is capped at B, and the source is trusted at 20%. The rule applies to every asset the pool accepts as collateral, supplied or not, because an attacker
          can bring the collateral with them. An asset whose volume could not be read is never called thin on a guess.
        </p>
      </section>

      <div className="mt-6">
        <Replay />
      </div>

      <h2 id="control" className="display mt-16 scroll-mt-24 text-[32px] sm:text-[40px]">
        Who can change a pool
      </h2>
      <p className="mt-3 max-w-[44rem] leading-relaxed text-fg-2">
        A pool&apos;s admin can replace its oracle, raise collateral factors and pause it. An address says little about who that is, so Mercury follows it: an
        account&apos;s signers and thresholds come from Horizon, and a contract&apos;s owner and timelock from its own storage.
      </p>
      <div className="card mt-6 overflow-x-auto">
        <table className="table w-full min-w-[640px] text-[15px]" aria-label="Kinds of admin control">
          <thead>
            <tr>
              <th className="!pl-6">Control</th>
              <th className="!text-right">Points lost</th>
              <th className="!pr-6">What Mercury found</th>
            </tr>
          </thead>
          <tbody>
            {CONTROL.map((c) => (
              <tr key={c.label}>
                <td className="!pl-6 font-semibold">{c.label}</td>
                <td className="num text-right">{c.cost}</td>
                <td className="!pr-6 leading-relaxed text-fg-2">{c.how}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 id="stress" className="display mt-16 scroll-mt-24 text-[32px] sm:text-[40px]">
        First-loss capital and a gap in prices
      </h2>
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <section className="card p-6 sm:p-7">
          <h3 className="text-[19px] font-bold tracking-[-0.02em]">Cover</h3>
          <p className="mt-3 leading-relaxed text-fg-2">
            SDF&apos;s standards give about {pct(SDF_BUFFER_BENCHMARK)} of what a protocol owes its users as the benchmark for first-loss capital. For a lending pool
            Mercury measures the backstop, net of withdrawals already queued, against what the pool has lent out, which is the part of deposits that can go bad.
            Against all deposits every ratio would be lower. A protocol with no first-loss capital scores zero and is capped at BB.
          </p>
        </section>
        <section className="card p-6 sm:p-7">
          <h3 className="text-[19px] font-bold tracking-[-0.02em]">Gap stress</h3>
          <p className="mt-3 leading-relaxed text-fg-2">
            Assume every dollar borrowed sits at its limit against the pool&apos;s riskiest collateral, then let that collateral fall at once, before anyone can
            liquidate. The loss is what the collateral no longer covers. Mercury reports the fall at which that loss equals the first-loss capital. With no
            buffer, the answer is one minus the collateral factor: a 90% factor leaves room for a 10% fall.
          </p>
        </section>
      </div>

      <h2 id="standards" className="display mt-16 scroll-mt-24 text-[32px] sm:text-[40px]">
        The SDF standards check
      </h2>
      <p className="mt-3 max-w-[44rem] leading-relaxed text-fg-2">
        The Stellar Development Foundation published{" "}
        <ExtLink href={SDF_STANDARDS_URL} className="text-fg underline decoration-line-2 hover:text-brand">
          security standards for DeFi on Stellar
        </ExtLink>
        . They ask each protocol for a public risk page. Mercury builds that page for every market from chain data, and reads the market against the seven areas
        that public data can answer. It is a reading of evidence, not a certification, and it does not change the grade.
      </p>
      <div className="card mt-6 overflow-x-auto">
        <table className="table w-full min-w-[760px] text-[15px]" aria-label="How each standard is checked">
          <thead>
            <tr>
              <th className="!pl-6">Area</th>
              <th>What Mercury reads</th>
              <th className="!pr-6">Counts as met</th>
            </tr>
          </thead>
          <tbody>
            {STANDARDS.map((s) => (
              <tr key={s.title}>
                <td className="!pl-6 font-semibold">{s.title}</td>
                <td className="leading-relaxed text-fg-2">{s.reads}</td>
                <td className="!pr-6 leading-relaxed text-fg-2">{s.met}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="display mt-16 text-[32px] sm:text-[40px]">Records and assets</h2>
      <section className="card mt-6 overflow-x-auto">
        <div className="px-6 pt-6">
          <h3 className="text-[22px] font-bold tracking-[-0.03em]">Protocol records</h3>
          <p className="mt-1 text-[14px] text-fg-2">Inputs to the security factor, reviewed {reviewed}. Each entry links to its source.</p>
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
                        <ExtLink key={a.url} href={a.url} className="block underline decoration-line-2 hover:text-brand">
                          {a.by}, {a.when}
                        </ExtLink>
                      ))
                    ) : (
                      <span className="text-bad">None published{p.forkOf ? `. Forks ${p.forkOf}` : ""}</span>
                    )}
                  </td>
                  <td className="!pr-6">
                    {p.incidents.length ? (
                      p.incidents.map((h) => (
                        <ExtLink key={h.url} href={h.url} className="block text-fg-2 hover:underline">
                          {h.date}, {h.scope === "pool" ? "one pool" : "protocol"}
                        </ExtLink>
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
        <h3 className="text-[22px] font-bold tracking-[-0.03em]">Collateral assets</h3>
        <p className="mt-2 max-w-[48rem] leading-relaxed text-fg-2">
          Tokenized assets use their own methodology, version {ASSET_METHODOLOGY}, with four factors: underlying credit ({ASSET_WEIGHTS.underlying}%), price integrity (
          {ASSET_WEIGHTS.pricing}%), redemption ({ASSET_WEIGHTS.redemption}%), and wrapper and issuer ({ASSET_WEIGHTS.wrapper}%). The grade sets the borrowing limit
          on the desk: AAA {LTV_BPS[7] / 100}%, AA {LTV_BPS[6] / 100}%, A {LTV_BPS[5] / 100}%, BBB {LTV_BPS[4] / 100}%, and nothing below BBB. The desk contract
          holds the same table and reads the grade on every action.
        </p>
      </section>

      <h2 id="quantum" className="display mt-16 scroll-mt-24 text-[32px] sm:text-[40px]">
        Quantum exposure
      </h2>
      <p className="mt-3 max-w-[44rem] leading-relaxed text-fg-2">
        A large quantum computer could work out a private key from an Ed25519 public key, and a classic Stellar address is that public key. So Mercury reads who
        holds each market&apos;s admin role and asks whether someone with such a machine could take it over. The answer sits beside the grade and does not change it.
        Stellar&apos;s own plan is in the{" "}
        <ExtLink href="https://stellar.org/blog/foundation-news/introducing-the-quantum-preparedness-plan" className="text-fg underline decoration-line-2 hover:text-brand">
          Quantum Preparedness Plan
        </ExtLink>
        .
      </p>
      <dl className="card mt-6 divide-y divide-line px-6">
        {QUANTUM.map(([k, v]) => (
          <div key={k} className="grid gap-1 py-4 sm:grid-cols-[180px_minmax(0,1fr)]">
            <dt className="font-semibold">{k}</dt>
            <dd className="text-fg-2">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 max-w-[44rem] leading-relaxed text-fg-2">
        Post-quantum describes what Mercury checks. Mercury&apos;s own keys and the grades it publishes are still signed with Ed25519, like the rest of the network.
      </p>

      <h2 id="limits" className="display mt-16 scroll-mt-24 text-[32px] sm:text-[40px]">
        What this does not do
      </h2>
      <ul className="card mt-6 divide-y divide-line">
        {LIMITS.map((l) => (
          <li key={l} className="px-6 py-4 leading-relaxed text-fg-2 sm:px-7">
            {l}
          </li>
        ))}
      </ul>

      <p className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
        <ExtLink href={`${REPO}/blob/main/apps/web/lib/rater/score.ts`} className="underline decoration-line-2 hover:text-brand">
          The scoring code
        </ExtLink>
        <ExtLink href={`${REPO}/blob/main/apps/web/lib/rater/score.test.ts`} className="underline decoration-line-2 hover:text-brand">
          Its tests
        </ExtLink>
        <Link href="/docs/contract" className="underline decoration-line-2 hover:text-brand">
          The ratings contract
        </Link>
        <Link href="/docs/risk" className="underline decoration-line-2 hover:text-brand">
          Mercury&apos;s own risk page
        </Link>
      </p>
    </div>
  );
}
