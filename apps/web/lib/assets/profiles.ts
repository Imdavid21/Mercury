/**
 * Profiles of tokenized assets on Stellar that the desk can grade.
 * Every input is taken from a public source listed beside it, as of the review date.
 */
export type Underlying = "us-gov" | "aaa-structured" | "ig-sovereign" | "gold";
export type Wrapper = "registered-fund" | "regulated-fund" | "spv-note" | "unregulated";
export type Redemption = "instant" | "same-day" | "daily" | "t2" | "weekly";

export interface AssetProfile {
  symbol: string;
  name: string;
  issuer: string;
  underlying: Underlying;
  underlyingNote: string;
  wrapper: Wrapper;
  wrapperNote: string;
  redemption: Redemption;
  redemptionNote: string;
  /** Independent prices a contract can read: oracle feeds plus an issuer NAV published onchain. */
  priceSources: string[];
  currency: "USD" | "MXN";
  /** Only issuer-approved wallets can hold it, so a lending contract needs the issuer's approval. */
  permissioned: boolean;
  /** Tokenized value on Stellar, USD, or null where no public source breaks it out. */
  stellarUsd: number | null;
  sources: { label: string; url: string }[];
}

export const REVIEWED = "2026-12-16";

export const PROFILES: AssetProfile[] = [
  {
    symbol: "BENJI",
    name: "Franklin OnChain U.S. Government Money Fund",
    issuer: "Franklin Templeton",
    underlying: "us-gov",
    underlyingNote: "US government money market fund (FOBXX); one share is one token.",
    wrapper: "registered-fund",
    wrapperNote: "SEC-registered 1940 Act money market fund, on Stellar since 2021.",
    redemption: "same-day",
    redemptionNote: "Redeemed with the fund through Benji Investments; NAV is set daily.",
    priceSources: ["RedStone", "Franklin NAV oracle"],
    currency: "USD",
    permissioned: true,
    stellarUsd: null,
    sources: [
      { label: "Franklin Templeton, BENJI", url: "https://digitalassets.franklintempleton.com/benji/?hsLang=en" },
      { label: "Stellar case study", url: "https://stellar.org/case-studies/franklin-templeton" },
      { label: "DefiLlama, Franklin Templeton", url: "https://defillama.com/rwa/platform/franklin-templeton" },
    ],
  },
  {
    symbol: "USDY",
    name: "Ondo US Dollar Yield",
    issuer: "Ondo Finance",
    underlying: "us-gov",
    underlyingNote: "Short-term US Treasuries and bank demand deposits.",
    wrapper: "spv-note",
    wrapperNote: "Note issued by Ondo USDY LLC, a BVI special purpose vehicle. Non-US holders only.",
    redemption: "t2",
    redemptionNote: "Redeemed for USDC through Ondo, T+0 to T+2, subject to terms.",
    priceSources: ["RedStone", "Ondo price oracle"],
    currency: "USD",
    permissioned: false,
    stellarUsd: 533_000_000,
    sources: [
      { label: "Eco, USDY vs BENJI", url: "https://eco.com/support/en/articles/14982162" },
      { label: "KuCoin, Stellar sovereign debt", url: "https://www.kucoin.com/blog/ae-stellar-overtakes-ethereum-in-tokenized-non-us-sovereign-debt-as-network-rwa-hits-3b" },
    ],
  },
  {
    symbol: "deJAAA",
    name: "Janus Henderson Anemoy AAA CLO Fund (DeFi wrapper)",
    issuer: "Centrifuge, Anemoy, Janus Henderson",
    underlying: "aaa-structured",
    underlyingNote: "AAA-rated floating-rate CLO tranches, sub-advised by Janus Henderson.",
    wrapper: "regulated-fund",
    wrapperNote: "Wrapper of JAAA, a BVI-regulated professional fund. The wrapper trades freely; primary redemption runs through JAAA.",
    redemption: "daily",
    redemptionNote: "Daily subscription and redemption, minimum 1,000 USDC.",
    priceSources: ["RedStone", "Chronicle proof of asset"],
    currency: "USD",
    permissioned: false,
    stellarUsd: 8_670_000,
    sources: [
      { label: "DefiLlama, deJAAA", url: "https://defillama.com/rwa/asset/dejaaa" },
      { label: "rwa.xyz, deJAAA", url: "https://app.rwa.xyz/assets/jaaa-derwa" },
      { label: "Yearn curation report, JAAA", url: "https://curation.yearn.fi/report/centrifuge-jaaa/" },
    ],
  },
  {
    symbol: "CETES",
    name: "Etherfuse Mexican CETES Stablebond",
    issuer: "Etherfuse",
    underlying: "ig-sovereign",
    underlyingNote: "Short-term Mexican Treasury bills, rated Baa2/BBB, held 1:1 at BBVA.",
    wrapper: "regulated-fund",
    wrapperNote: "Stablebond under the Swiss DLT Act (FINMA); institutional custody at Anchorage Digital.",
    redemption: "instant",
    redemptionNote: "Redeemable instantly through the Etherfuse SDK or app.",
    priceSources: ["RedStone (FX-adjusted)", "Etherfuse price feed"],
    currency: "MXN",
    permissioned: false,
    stellarUsd: 3_250_000,
    sources: [
      { label: "DefiLlama, CETES", url: "https://defillama.com/rwa/asset/CETES" },
      { label: "rwa.xyz, CETES", url: "https://app.rwa.xyz/assets/CETES" },
      { label: "Anchorage Digital custody", url: "https://www.businesswire.com/news/home/20260615043090/en/" },
    ],
  },
];
