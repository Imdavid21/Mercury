import { WEIGHTS } from "@/lib/rater/score";
import { METHODOLOGY_VERSION } from "@/lib/rater/types";

export const metadata = { title: "Methodology" };

const FACTORS = [
  {
    name: "Oracle integrity",
    weight: WEIGHTS.oracle,
    measured: "Freshness of the pool oracle's price for every collateral asset, weighted by borrowing power. Assets that are hard to price from deep markets, such as tokenized funds and unclassified tokens, are discounted.",
    next: "Gap between the pool's price and the Price Guard median across Reflector, RedStone and Chainlink.",
  },
  {
    name: "Collateral quality",
    weight: WEIGHTS.collateral,
    measured: "Each collateral asset scores by class: USD stablecoins highest, then non-USD stablecoins, major crypto, tokenized funds, governance tokens and unclassified tokens. An aggressive collateral factor for the class costs points.",
    next: "DEX depth for each collateral asset against the pool's exposure to it.",
  },
  {
    name: "Backstop coverage",
    weight: WEIGHTS.backstop,
    measured: "Backstop value, net of deposits queued to withdraw, against everything borrowed from the pool. Cover of 25% or more scores 100.",
    next: "Backstop composition and how quickly it could be sold into a loss.",
  },
  {
    name: "Liquidity",
    weight: WEIGHTS.liquidity,
    measured: "Utilization of the USDC reserve: full marks up to 70%, falling to 15 at 95%. A small withdrawable balance costs points.",
    next: "Utilization history, so a market that runs hot every week scores lower than one spiking once.",
  },
  {
    name: "Protocol and admin",
    weight: WEIGHTS.protocol,
    measured: "Pool status, and whether the pool admin is a contract or a single account. Blend v2 contracts were audited with formal verification.",
    next: "Pending admin changes in the reserve queue, and contract age.",
  },
  {
    name: "Concentration",
    weight: WEIGHTS.concentration,
    measured: "Not scored in this version. Its weight is spread across the other five factors.",
    next: "Share of debt held by the five largest borrowers, and of supply from the five largest suppliers, from an event indexer.",
  },
];

const CAPS = [
  ["Pool frozen or in setup", "D"],
  ["Pool on ice, borrowing blocked", "B"],
  ["A collateral asset has no oracle price", "B"],
  ["A collateral price is older than 24 hours", "B"],
  ["Backstop covers less than 5% of borrowing", "BB"],
  ["Less than $250K of USDC supplied", "BBB"],
];

const SCALE = [
  ["AAA", "90 to 100"],
  ["AA", "80 to 89"],
  ["A", "70 to 79"],
  ["BBB", "60 to 69"],
  ["BB", "50 to 59"],
  ["B", "40 to 49"],
  ["CCC", "below 40"],
  ["D", "frozen, drained or in default"],
];

const SHADES = ["#5b65dc", "#2a3190", "#8a92e8", "#122056", "#b3b8f2", "#dcd7cb"];

export default function Methodology() {
  return (
    <div className="mx-auto max-w-[1180px] px-6 pt-14">
      <div className="max-w-[44rem]">
        <h1 className="display text-[48px] leading-[1.04] sm:text-[64px]">How a grade is built</h1>
        <p className="mt-6 text-[17px] leading-relaxed text-ink-2">
          Methodology v{METHODOLOGY_VERSION}. Each market scores 0 to 100 on weighted factors read from onchain data. Hard
          caps then apply, so one serious flaw cannot be averaged away. Every grade is published with a hash of its inputs,
          and the raw inputs are served at <span className="font-mono text-[14px]">/api/markets</span>, so anyone can
          recompute it.
        </p>
      </div>

      <section className="mt-14">
        <h2 className="display text-[30px] leading-tight">Weights</h2>
        <div className="mt-5 flex h-12 overflow-hidden rounded-lg" role="img" aria-label="Factor weights as shares of the score">
          {FACTORS.map((f, i) => (
            <div
              key={f.name}
              className="flex items-center border-r border-white/70 px-3 text-xs font-medium text-white last:border-r-0"
              style={{ width: `${f.weight}%`, background: SHADES[i], color: i >= 4 ? "#122056" : "#ffffff" }}
            >
              <span className="num truncate">{f.weight}%</span>
            </div>
          ))}
        </div>
        <div className="mt-8 divide-y divide-rule border-y border-rule">
          {FACTORS.map((f, i) => (
            <div key={f.name} className="grid gap-3 py-6 sm:grid-cols-[240px_1fr]">
              <div className="flex items-start gap-3">
                <span className="mt-1.5 h-3 w-3 shrink-0 rounded-sm" style={{ background: SHADES[i] }} />
                <div>
                  <h3 className="text-[16px] font-semibold">{f.name}</h3>
                  <p className="num text-sm text-slate">{f.weight}% of the score</p>
                </div>
              </div>
              <div className="max-w-[44rem] space-y-2 text-[15px] leading-relaxed">
                <p className="text-ink">{f.measured}</p>
                <p className="text-slate">Next version adds {f.next.charAt(0).toLowerCase() + f.next.slice(1)}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="mt-16 grid gap-12 lg:grid-cols-2">
        <section>
          <h2 className="display text-[30px] leading-tight">Hard caps</h2>
          <p className="mt-1 text-sm text-slate">The lowest cap that applies sets the highest grade a market can reach.</p>
          <dl className="mt-5 divide-y divide-rule border-y border-rule">
            {CAPS.map(([reason, cap]) => (
              <div key={reason} className="flex items-center justify-between gap-6 py-3.5">
                <dt className="text-ink-2">{reason}</dt>
                <dd className="serif-figure text-[20px]">{cap}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section>
          <h2 className="display text-[30px] leading-tight">Grade scale</h2>
          <p className="mt-1 text-sm text-slate">Scores map to letters, the way credit ratings are printed.</p>
          <dl className="mt-5 divide-y divide-rule border-y border-rule">
            {SCALE.map(([g, range]) => (
              <div key={g} className="flex items-center justify-between gap-6 py-3.5">
                <dt className="serif-figure text-[20px]">{g}</dt>
                <dd className="num text-ink-2">{range}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <section className="mt-16 max-w-[44rem]">
        <h2 className="display text-[30px] leading-tight">Grading collateral for the desk</h2>
        <p className="mt-4 text-[16px] leading-relaxed text-ink-2">
          Tokenized assets use a separate methodology, v0.2, with four factors: underlying credit (35%), price integrity (25%), redemption (20%),
          and wrapper and issuer (20%). An asset priced in another currency is capped at A, one with a single price source at BBB, and one with
          under $1M tokenized on Stellar at BB. The grade sets the desk&apos;s loan-to-value: AAA 90%, AA 85%, A 75%, BBB 60%, below BBB nothing.
          Each asset&apos;s report on the desk lists the sources behind its inputs.
        </p>
      </section>

      <section className="mt-16 max-w-[44rem]">
        <h2 className="display text-[30px] leading-tight">Why oracle integrity carries the most weight</h2>
        <p className="mt-4 text-[16px] leading-relaxed text-ink-2">
          In February 2026 about $10M was drained from a Blend lending pool. Its collateral token was priced from a DEX
          market with almost no volume, so the attacker pushed the price up and borrowed against the inflated value. A
          check on how each collateral asset is priced would have flagged that pool before the drain, which is why that
          check leads the score.
        </p>
      </section>
    </div>
  );
}
