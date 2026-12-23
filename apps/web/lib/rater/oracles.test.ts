import { describe, expect, it } from "vitest";
import {
  accountControl,
  aggregatorSource,
  classicOf,
  contractControl,
  directFeed,
  instanceStorage,
  registryControl,
  type AggregatorRead,
} from "./oracles";

// Answers read from mainnet on 23 Dec 2026, trimmed. Contract ids are the real ones.
const XLM = "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA";
const USDC = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";
const USTRY = "CBLV4ATSIWU67CFSQU2NVRKINQIKUZ2ODSZBUJTJ43VJVRSBTZYOPNUR";

/** Oracle CCVT…OATS, used by the Fixed pools. */
const FIXED: AggregatorRead = {
  maxAge: 900,
  oracles: [{ address: "CAFJZQWSED6YAWZU3GWRTOCNPPCGBN32L7QV43XX5LZLFTK6JLN34DLN", decimals: 14, index: 0, resolution: 300 }],
  configs: {
    [`Stellar,${XLM}`]: { asset: ["Other", "XLM"], max_dev: 60, oracle_index: 0 },
    [`Stellar,${USDC}`]: { asset: ["Other", "USDC"], max_dev: 20, oracle_index: 0 },
  },
};

/** Oracle CD74…MXXR, used by the YieldBlox pool. Its base asset is USDC. */
const YIELDBLOX: AggregatorRead = {
  maxAge: 900,
  oracles: [{ address: "CALI2BYU2JE6WVRUFYTS6MSBNEHGJ35P4AVCZYF3B6QOE3QKOB2PLE6M", decimals: 14, index: 0, resolution: 300 }],
  configs: {
    [`Stellar,${XLM}`]: { asset: ["Stellar", XLM], max_dev: 0, oracle_index: 0 },
    [`Stellar,${USTRY}`]: { asset: ["Stellar", USTRY], max_dev: 10, oracle_index: 0 },
  },
};

describe("price sources", () => {
  it("reads the Fixed pools as priced from Reflector's exchange feed", () => {
    expect(aggregatorSource(FIXED, XLM)).toMatchObject({ kind: "exchanges", maxDev: 60 });
    expect(aggregatorSource(FIXED, USDC)).toMatchObject({ kind: "exchanges", maxDev: 20 });
  });

  it("reads YieldBlox USTRY as priced from Stellar DEX trades", () => {
    expect(aggregatorSource(YIELDBLOX, USTRY)).toMatchObject({ kind: "dex", maxDev: 10 });
    expect(aggregatorSource(YIELDBLOX, XLM)).toMatchObject({ kind: "dex", maxDev: 0 });
  });

  it("treats an asset the aggregator has no config for as its fixed base asset", () => {
    expect(aggregatorSource(YIELDBLOX, USDC).kind).toBe("fixed");
  });

  it("does not guess at a feed it does not know", () => {
    const odd: AggregatorRead = { oracles: [{ address: "CUNKNOWN", decimals: 7, index: 0, resolution: 300 }], configs: { [`Stellar,${XLM}`]: { asset: 0, max_dev: 5, oracle_index: 0 } } };
    expect(aggregatorSource(odd, XLM).kind).toBe("unknown");
    expect(directFeed("CUNKNOWN")).toBeNull();
    expect(directFeed("CALI2BYU2JE6WVRUFYTS6MSBNEHGJ35P4AVCZYF3B6QOE3QKOB2PLE6M")?.source.kind).toBe("dex");
  });
});

describe("who controls a pool", () => {
  const thresholds = (n: number) => ({ low_threshold: n, med_threshold: n, high_threshold: n });

  it("sees a locked admin: the old Fixed pool's key has weight 0", () => {
    const c = accountControl({ thresholds: thresholds(0), signers: [{ key: "GAX2", weight: 0 }] }, "GAX2VVWVHU5YQY5J3NJBXKHI3FFKZN54BE6GRJCWSIKSBZTQWJJNJMPC");
    expect(c.kind).toBe("locked");
  });

  it("sees a single key", () => {
    const c = accountControl({ thresholds: thresholds(0), signers: [{ key: "GBC7", weight: 1 }] }, "GBC7HYZNLGNOICHXWENZFS4GFMWJ3Y5AK4WSBEJPW7J3PH4QWHYDV3NB");
    expect(c).toMatchObject({ kind: "single", label: "Single key" });
  });

  it("sees a 4 of 7 multisig behind the Fixed v2.1 admin", () => {
    const signers = [..."abcdefg"].map((k) => ({ key: k, weight: 1 })).concat({ key: "master", weight: 0 });
    const c = accountControl({ thresholds: thresholds(4), signers, home_domain: "sc.yieldblox.finance" }, "GBCAS7XIGDRZY4BMABJMGGW7J3YTITRRV5BTEMFQE5ZZSSVWHHX2ZSS4");
    expect(c).toMatchObject({ kind: "multisig", label: "4 of 7 multisig", threshold: 4, signers: 7 });
    expect(c.detail).toContain("sc.yieldblox.finance");
  });

  it("counts weights, not signers", () => {
    const c = accountControl({ thresholds: thresholds(3), signers: [{ key: "a", weight: 2 }, { key: "b", weight: 1 }, { key: "c", weight: 1 }] }, "GX");
    expect(c.label).toBe("2 of 3 multisig");
  });

  it("reads a governor contract's timelock from its instance storage", () => {
    const entry = {
      contract_data: {
        val: {
          contract_instance: {
            storage: [
              { key: { symbol: "Council" }, val: { address: "GBCAS7XIGDRZY4BMABJMGGW7J3YTITRRV5BTEMFQE5ZZSSVWHHX2ZSS4" } },
              { key: { symbol: "Settings" }, val: { map: [{ key: { symbol: "timelock" }, val: { u32: 34560 } }, { key: { symbol: "quorum" }, val: { u32: 500 } }] } },
            ],
          },
        },
      },
    };
    const storage = instanceStorage(entry);
    expect(storage.Council).toBe("GBCAS7XIGDRZY4BMABJMGGW7J3YTITRRV5BTEMFQE5ZZSSVWHHX2ZSS4");
    const c = contractControl("CANSYFVMIP7JVYEZQ463Y2I2VLEVNLDJJ4QNZTDBGLOOGKURPTW4A6FQ", storage, { kind: "multisig", label: "4 of 7 multisig", threshold: 4, signers: 7 });
    expect(c).toMatchObject({ kind: "dao", label: "DAO vote, 2 day timelock", timelock: 172_800 });
  });

  it("passes an owner's control through an owner contract", () => {
    const storage = instanceStorage({ contract_data: { val: { contract_instance: { storage: [{ key: { vec: [{ symbol: "Owner" }] }, val: { address: "GOWNER" } }] } } } });
    expect(storage.Owner).toBe("GOWNER");
    expect(contractControl("CADMIN", storage, { kind: "multisig", label: "4 of 7 multisig" }).kind).toBe("multisig");
    expect(contractControl("CADMIN", {}, null).kind).toBe("contract");
  });

  it("takes Templar's stated threshold from its registry", () => {
    expect(registryControl("CCDZ", "OpenZeppelin multisig smart account, threshold 2 of 3 signers GAY4, GBJF and GA7Q")).toMatchObject({ kind: "multisig", label: "2 of 3 multisig" });
    expect(registryControl("CCDZ", "no numbers here")).toBeNull();
  });
});

describe("classic assets", () => {
  it("parses CODE:ISSUER and rejects contract-only tokens", () => {
    expect(classicOf("USTRY:GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC")).toEqual({ code: "USTRY", issuer: "GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC" });
    expect(classicOf("deJAAA")).toBeNull();
    expect(classicOf("native")).toBeNull();
  });
});
