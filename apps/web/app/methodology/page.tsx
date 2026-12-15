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

export default function Methodology() {
  return (
    <div className="mx-auto max-w-4xl px-5 pt-12">
      <h1 className="font-serif text-[44px] font-normal leading-tight tracking-[-0.01em] sm:text-[56px]">
        How a grade is built.
      </h1>
      <p className="mt-4 text-lg leading-relaxed text-soft">
        Methodology v{METHODOLOGY_VERSION}. Each market scores 0 to 100 on weighted factors read from onchain data,
        then hard caps apply so one serious flaw cannot be averaged away. Every rating publishes a hash of its inputs,
        and the raw inputs are served at <span className="font-mono text-sm">/api/markets</span>, so anyone can
        recompute a grade.
      </p>

      <h2 className="mt-14 font-serif text-[30px] font-normal tracking-[-0.01em]">Factors</h2>
      <div className="mt-5 divide-y divide-line rounded-[18px] border border-line bg-panel">
        {FACTORS.map((f) => (
          <div key={f.name} className="grid gap-3 p-6 sm:grid-cols-[200px_1fr]">
            <div>
              <div className="font-medium">{f.name}</div>
              <div className="num mt-1 font-mono text-xs text-faint">{f.weight}% weight</div>
            </div>
            <div className="space-y-2 text-sm leading-relaxed">
              <p className="text-soft">{f.measured}</p>
              <p className="text-faint">Next version adds: {f.next}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-14 grid gap-6 sm:grid-cols-2">
        <div>
          <h2 className="font-serif text-[30px] font-normal tracking-[-0.01em]">Hard caps</h2>
          <ul className="mt-5 divide-y divide-line rounded-[18px] border border-line bg-panel text-sm">
            {CAPS.map(([reason, cap]) => (
              <li key={reason} className="flex items-center justify-between gap-4 px-5 py-3.5">
                <span className="text-soft">{reason}</span>
                <span className="font-mono font-semibold">{cap}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="font-serif text-[30px] font-normal tracking-[-0.01em]">Grade scale</h2>
          <ul className="mt-5 divide-y divide-line rounded-[18px] border border-line bg-panel text-sm">
            {SCALE.map(([g, range]) => (
              <li key={g} className="flex items-center justify-between gap-4 px-5 py-3.5">
                <span className="font-mono font-semibold">{g}</span>
                <span className="text-soft">{range}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <h2 className="mt-14 font-serif text-[30px] font-normal tracking-[-0.01em]">Why oracle integrity carries the most weight</h2>
      <p className="mt-4 leading-relaxed text-soft">
        In February 2026 about $10M was drained from a Blend lending pool. Its collateral token was priced from a DEX
        market with almost no volume, so the attacker pushed the price up and borrowed against the inflated value. A
        check on how each collateral asset is priced would have flagged that pool before the drain, which is why that
        check leads the score.
      </p>
    </div>
  );
}
