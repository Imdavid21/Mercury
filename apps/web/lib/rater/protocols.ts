/**
 * What Mercury knows about each lending protocol's code and history, with the public source for every line.
 * Reviewed 23 Dec 2026. Onchain data cannot tell us any of this, so it is kept here, versioned with the methodology.
 */

export interface Audit {
  by: string;
  when: string;
  formal?: boolean;
  url: string;
}

export interface Incident {
  /** ISO date. */
  date: string;
  /** "pool" when one market was hit, "protocol" when the protocol's own keys or code were. */
  scope: "pool" | "protocol";
  /** Pool contract ids the incident applies to, when scope is "pool". */
  pools?: string[];
  /** Matches pool names too, for pools redeployed under a new id. */
  poolName?: RegExp;
  summary: string;
  url: string;
}

export interface ProtocolProfile {
  name: string;
  /** ISO month the code first held user funds on Stellar mainnet. */
  live: string;
  audits: Audit[];
  /** Code this protocol forked. Its audits count for less than the protocol's own. */
  forkOf?: string;
  /** True for protocols whose pools Mercury reads without a backstop or full oracle view. */
  partialData?: boolean;
  incidents: Incident[];
  /** What the protocol's own documentation says that changes how a lender should read its markets. */
  facts?: { label: string; value: string; url: string }[];
  site: string;
  logo: string;
}

const BLEND_AUDITS: Audit[] = [
  {
    by: "Code4rena contest with Certora formal verification",
    when: "Feb to Mar 2025",
    formal: true,
    url: "https://code4rena.com/reports/2025-02-blend-v2-audit-certora-formal-verification",
  },
  { by: "Code4rena mitigation review", when: "Apr 2025", url: "https://code4rena.com/audits/2025-04-blend-v2-mitigation-review" },
];

const BLEND_FACTS = [
  {
    label: "Who takes a loss",
    value: "Backstop depositors first. They earn a share of borrower interest for it, bad debt is paid by auctioning their deposits, and they wait 17 days to withdraw.",
    url: "https://docs.blend.capital/users/backstopping",
  },
  {
    label: "Who sets risk",
    value: "Each pool's own admin picks its oracle and collateral factors. The YieldBlox loss came from one pool's oracle choice, not from Blend's contracts.",
    url: "https://docs.blend.capital/pool-creators/selecting-an-oracle",
  },
];

const YIELDBLOX: Incident = {
  date: "2026-02-22",
  scope: "pool",
  pools: ["CCCCIQSDILITHMM7PBSLVDT5MISSY7R26MNZXCX4H7J5JQ5FPIYOGYFS"],
  poolName: /yieldblox/i,
  summary: "About $10M lost when the pool's USTRY oracle was manipulated through a thin SDEX market. A pool configuration failure, not a Blend contract bug.",
  url: "https://rekt.news/yieldblox-rekt",
};

/** When these records were last checked against their sources. */
export const PROTOCOLS_REVIEWED = "2026-12-23";

export const PROTOCOLS: Record<string, ProtocolProfile> = {
  "Blend v2": {
    name: "Blend v2",
    live: "2025-04",
    audits: BLEND_AUDITS,
    incidents: [YIELDBLOX],
    facts: BLEND_FACTS,
    site: "https://www.blend.capital",
    logo: "/protocols/blend.jpg",
  },
  "Blend v2.1": {
    name: "Blend v2.1",
    live: "2025-09",
    audits: BLEND_AUDITS,
    incidents: [YIELDBLOX],
    facts: BLEND_FACTS,
    site: "https://www.blend.capital",
    logo: "/protocols/blend.jpg",
  },
  "Templar Precept": {
    name: "Templar Precept",
    live: "2026-10",
    forkOf: "Blend v2",
    audits: [
      {
        by: "Guardian, review of the Precept fork",
        when: "Oct 2026",
        url: "https://github.com/Templar-Protocol/precept/blob/main/docs/security.md",
      },
      {
        by: "Machine-checked proofs of seven safety invariants (Kani, Certora, Verus)",
        when: "2026",
        formal: true,
        url: "https://github.com/Templar-Protocol/precept/blob/main/VERIFICATION.md",
      },
    ],
    incidents: [],
    facts: [
      {
        label: "Who takes a loss",
        value: "Lenders of the reserve, pro rata, in the same transaction. There is no insurance fund, and the backstop contract holds nothing for the pool.",
        url: "https://github.com/Templar-Protocol/precept/blob/main/docs/lending-economics.md",
      },
      {
        label: "Official markets",
        value: "None listed yet. Templar's registry records what it has deployed, not what is official.",
        url: "https://github.com/Templar-Protocol/precept/blob/main/docs/official-markets.md",
      },
      {
        label: "Prices",
        value: "A proxy needs three or more independent sources per asset and returns their low-middle median. The pool's adapter has no owner and cannot be upgraded.",
        url: "https://github.com/Templar-Protocol/precept/blob/main/docs/lending-economics.md",
      },
    ],
    site: "https://www.templarfi.org",
    logo: "/protocols/templar.jpg",
  },
  "BLNT V3": {
    name: "BLNT V3",
    live: "2026-06",
    forkOf: "Blend v2",
    audits: [],
    incidents: [],
    site: "https://defillama.com/protocol/blnt-v3",
    logo: "/protocols/blnt.jpg",
  },
  Peridot: {
    name: "Peridot",
    live: "2026-04",
    partialData: true,
    audits: [{ by: "Halborn", when: "Mar to Apr 2026", url: "https://www.halborn.com/audits/peridot-protocol/smart-contract-assessment-e9c4bc" }],
    incidents: [
      {
        date: "2026-11-12",
        scope: "protocol",
        summary: "Earlier markets retired after a key compromise. The current markets are supply only, with borrowing disabled.",
        url: "https://github.com/DefiLlama/DefiLlama-Adapters/blob/main/projects/peridot/index.js",
      },
    ],
    site: "https://peridot.finance",
    logo: "/protocols/peridot.jpg",
  },
  Alula: {
    name: "Alula",
    live: "2026-02",
    partialData: true,
    audits: [{ by: "Halborn", when: "Dec 2025 to Feb 2026", url: "https://www.halborn.com/audits/alula-finance/smart-contracts-cd8f6d" }],
    incidents: [],
    site: "https://alula-landing.pages.dev",
    logo: "/protocols/alula.jpg",
  },
  Slender: {
    name: "Slender",
    live: "2024-06",
    partialData: true,
    audits: [{ by: "Certora, via the Soroban Security Audit Bank", when: "2024", url: "https://stellar.org/audit-bank/projects?page=2" }],
    incidents: [],
    site: "https://slender.fi",
    logo: "/protocols/slender.jpg",
  },
};

export function profileFor(protocol: string): ProtocolProfile | null {
  return PROTOCOLS[protocol.replace(/ testnet$/, "")] ?? null;
}

const MONTH = 30.44 * 86400;

export function monthsLive(p: ProtocolProfile, now: number) {
  const start = Date.parse(`${p.live}-01T00:00:00Z`) / 1000;
  return Math.max(0, (now - start) / MONTH);
}

/** Incidents in the twelve months before `now` that touch this pool or the whole protocol. */
export function recentIncidents(p: ProtocolProfile, pool: string, poolName: string, now: number) {
  return p.incidents.filter((i) => {
    const age = now - Date.parse(`${i.date}T00:00:00Z`) / 1000;
    if (age < 0 || age > 365 * 86400) return false;
    if (i.scope === "protocol") return true;
    return (i.pools ?? []).includes(pool) || (i.poolName ? i.poolName.test(poolName) : false);
  });
}
