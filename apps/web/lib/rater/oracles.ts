import type { Control, OracleInfo, PriceSource, PriceSourceKind } from "./types";

/**
 * Price feeds Mercury recognises by contract id. Ids come from the Stellar developer docs,
 * https://developers.stellar.org/docs/data/oracles/oracle-providers, checked 23 Dec 2026.
 *
 * The kind matters more than the brand. A "dex" feed prices an asset from trades on the Stellar DEX, so a thin
 * market there can be moved with one order. That is how the YieldBlox pool lost about $10M on 22 Feb 2026.
 */
export const FEEDS: Record<string, { kind: PriceSourceKind; label: string }> = {
  // Reflector, mainnet
  CALI2BYU2JE6WVRUFYTS6MSBNEHGJ35P4AVCZYF3B6QOE3QKOB2PLE6M: { kind: "dex", label: "Reflector, Stellar DEX feed" },
  CAFJZQWSED6YAWZU3GWRTOCNPPCGBN32L7QV43XX5LZLFTK6JLN34DLN: { kind: "exchanges", label: "Reflector, exchange feed" },
  CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC: { kind: "fx", label: "Reflector, fiat rates feed" },
  // Reflector, testnet
  CAVLP5DH2GJPZMVO7IJY4CVOD5MWEFTJFVPD2YY2FQXOQHRGHK4D6HLP: { kind: "dex", label: "Reflector, Stellar DEX feed" },
  CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63: { kind: "exchanges", label: "Reflector, exchange feed" },
  CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W: { kind: "fx", label: "Reflector, fiat rates feed" },
  // RedStone, mainnet and testnet
  CBMGLKUQZVSAIL5CPDDAWSUY7MAKXISHMOZEVLMBUWBMFGHRJSR4WYRF: { kind: "exchanges", label: "RedStone" },
  CA526Y2NQWGWVVQ7RFFPGAZMU66PSYJ3UC2MTVAV4ZU7OM5BOPHDXUSG: { kind: "exchanges", label: "RedStone" },
  CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3: { kind: "exchanges", label: "RedStone" },
  // Band
  CCQXWMZVM3KRTXTUPTN53YHL272QGKF32L7XEDNZ2S6OSUFK3NFBGG5M: { kind: "exchanges", label: "Band" },
  CBRV5ZEQSSCQ4FFO64OF46I3UASBVEJNE5C2MCFWVIXL4Z7DMD7PJJMF: { kind: "exchanges", label: "Band" },
  // Chainlink data feeds proxy
  CDQBHEUGLDHMSUHG4IH33RJBUTMNCZOT4JIAQR4WZFRDZW6DR6S32ZLZ: { kind: "exchanges", label: "Chainlink data feeds" },
  CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4: { kind: "exchanges", label: "Chainlink data feeds" },
};

/** Shape of `oracles()` and `asset_configs()` on Blend's oracle aggregator, after scValToNative. */
export interface AggregatorRead {
  maxAge?: number;
  oracles: { address: string; index: number; resolution: number; decimals: number }[];
  /** Keyed "Stellar,<asset id>" or "Other,<symbol>". */
  configs: Record<string, { asset: unknown; oracle_index: number; max_dev: number }>;
}

const UNKNOWN_SOURCE: PriceSource = { kind: "unknown", label: "Source not identified" };

/**
 * Where a Blend oracle aggregator takes one asset's price from.
 * Assets the pool prices that have no config are the aggregator's base assets, which it fixes at 1.
 */
export function aggregatorSource(read: AggregatorRead, assetId: string): PriceSource {
  const cfg = read.configs[`Stellar,${assetId}`];
  if (!cfg) return { kind: "fixed", label: "Fixed at 1.00 by the pool's oracle" };
  const oracle = read.oracles.find((o) => Number(o.index) === Number(cfg.oracle_index));
  if (!oracle) return UNKNOWN_SOURCE;
  const known = FEEDS[oracle.address];
  return {
    kind: known?.kind ?? "unknown",
    label: known?.label ?? "Feed not identified",
    feed: oracle.address,
    maxDev: Number(cfg.max_dev),
  };
}

export function aggregatorInfo(read: AggregatorRead): OracleInfo {
  return { kind: "blend-aggregator", label: "Blend oracle aggregator", maxAge: read.maxAge };
}

/** Templar's adapter reads a proxy that needs three or more sources per asset and returns their low-middle median. */
export const TEMPLAR_SOURCE: PriceSource = { kind: "median", label: "Median of 3 or more sources, Templar proxy" };
export const TEMPLAR_INFO: OracleInfo = { kind: "templar-proxy", label: "Templar proxy oracle", minSources: 3 };

export function directFeed(oracleId: string): { info: OracleInfo; source: PriceSource } | null {
  const known = FEEDS[oracleId];
  if (!known) return null;
  return { info: { kind: "feed", label: known.label }, source: { kind: known.kind, label: known.label, feed: oracleId } };
}

// ---------- who controls the pool ----------

export interface HorizonAccount {
  thresholds: { low_threshold: number; med_threshold: number; high_threshold: number };
  signers: { key: string; weight: number }[];
  home_domain?: string;
}

const short = (id: string) => `${id.slice(0, 4)}…${id.slice(-4)}`;

/**
 * Reads a classic account's signers the way the network does: an operation passes when the weights that signed
 * reach the threshold. Pool admin calls are medium-threshold operations, and a threshold of 0 behaves as 1.
 */
export function accountControl(account: HorizonAccount, address: string): Control {
  const need = Math.max(1, Number(account.thresholds.med_threshold));
  const weights = account.signers.map((s) => Number(s.weight)).filter((w) => w > 0).sort((a, b) => b - a);
  const total = weights.reduce((a, b) => a + b, 0);
  const where = account.home_domain ? `${short(address)}, ${account.home_domain}` : short(address);
  if (total < need) {
    return { kind: "locked", label: "Locked, no key can sign", detail: `Admin account ${where} has no signer with enough weight, so the pool cannot be changed.` };
  }
  let sum = 0;
  let k = 0;
  for (const w of weights) {
    sum += w;
    k += 1;
    if (sum >= need) break;
  }
  if (k <= 1) {
    return { kind: "single", label: "Single key", detail: `One key signs for admin account ${where}.`, threshold: 1, signers: weights.length };
  }
  return {
    kind: "multisig",
    label: `${k} of ${weights.length} multisig`,
    detail: `Admin account ${where} needs ${k} of its ${weights.length} signers.`,
    threshold: k,
    signers: weights.length,
  };
}

/** Flat view of a contract instance's storage: symbol keys to plain values. */
export type InstanceStorage = Record<string, unknown>;

const LEDGER_SECONDS = 5;

/**
 * A contract holds the admin role. Mercury looks for the two shapes seen on mainnet: an owner address in instance
 * storage, and a governor with a council and a timelock.
 */
export function contractControl(
  address: string,
  storage: InstanceStorage,
  owner: Control | null,
): Control {
  const settings = storage.Settings as Record<string, unknown> | undefined;
  if (settings && settings.timelock !== undefined) {
    const timelock = Number(settings.timelock) * LEDGER_SECONDS;
    const days = Math.round((timelock / 86400) * 10) / 10;
    const council = owner?.kind === "multisig" ? `, council ${owner.label}` : "";
    return {
      kind: "dao",
      label: `DAO vote, ${days} day timelock`,
      detail: `Governor contract ${short(address)}${council}.`,
      timelock,
      threshold: owner?.threshold,
      signers: owner?.signers,
    };
  }
  if (owner) {
    return { ...owner, detail: `Owner of admin contract ${short(address)}. ${owner.detail ?? ""}`.trim() };
  }
  return { kind: "contract", label: "Contract, type not identified", detail: `Admin is contract ${short(address)}.` };
}

type XdrJson = Record<string, unknown> | string | number | boolean | null;

/** ScVal in XDR-JSON form (what the SDK emits from JSON.stringify) to plain values. */
export function fromXdrJson(v: XdrJson): unknown {
  if (v === null || typeof v !== "object") return v;
  const [tag, body] = Object.entries(v)[0] ?? [];
  switch (tag) {
    case "symbol":
    case "string":
    case "address":
    case "bool":
    case "bytes":
      return body;
    case "u32":
    case "i32":
      return Number(body);
    case "u64":
    case "i64":
    case "u128":
    case "i128":
    case "u256":
    case "i256":
    case "timepoint":
    case "duration":
      return Number(body);
    case "vec":
      return ((body as XdrJson[] | null) ?? []).map(fromXdrJson);
    case "map":
      return Object.fromEntries(
        ((body as { key: XdrJson; val: XdrJson }[] | null) ?? []).map((e) => [String(fromXdrJson(e.key)), fromXdrJson(e.val)]),
      );
    default:
      return body;
  }
}

/** Instance storage of a contract, keyed by the symbol each entry is stored under. */
export function instanceStorage(entryJson: unknown): InstanceStorage {
  const storage =
    (entryJson as { contract_data?: { val?: { contract_instance?: { storage?: { key: XdrJson; val: XdrJson }[] | null } } } })
      ?.contract_data?.val?.contract_instance?.storage ?? [];
  const out: InstanceStorage = {};
  for (const e of storage ?? []) {
    const key = fromXdrJson(e.key);
    const name = Array.isArray(key) ? String(key[0]) : String(key);
    out[name] = fromXdrJson(e.val);
  }
  return out;
}

/** Templar publishes each admin smart account's threshold in its deployment registry. */
export function registryControl(address: string, label: string): Control | null {
  const m = /threshold (\d+) of (\d+)/i.exec(label);
  if (!m) return null;
  const threshold = Number(m[1]);
  const signers = Number(m[2]);
  return {
    kind: threshold > 1 ? "multisig" : "single",
    label: threshold > 1 ? `${threshold} of ${signers} multisig` : "Single key",
    detail: `Smart account ${short(address)}, per Templar's deployment registry.`,
    threshold,
    signers,
  };
}

/** Parse "CODE:ISSUER" from a Stellar asset contract's name. Contract-only tokens return null. */
export function classicOf(name: string): { code: string; issuer: string } | null {
  const m = /^([A-Za-z0-9]{1,12}):(G[A-Z2-7]{55})$/.exec(name.trim());
  return m ? { code: m[1], issuer: m[2] } : null;
}
