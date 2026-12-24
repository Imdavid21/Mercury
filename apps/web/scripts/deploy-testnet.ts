/**
 * Deploys the full Mercury testnet stack and runs the demo flow.
 *
 * 1. Test USDC (a SEP-41 token with a public faucet) and BLND (issued by a fresh account).
 * 2. A Blend v2 deployment built from the WASMs Blend publishes in
 *    blend-contract-sdk: emitter, Comet BLND:USDC pool, backstop, pool factory,
 *    and one lending pool with a USDC reserve and a test XLM collateral reserve, activated through the
 *    backstop. A borrower account borrows USDC against test XLM, so the market has real utilization and a rate.
 * 3. Mercury: test feeds with pinned prices, Price Guard, Ratings, three vaults and their Blend adapters.
 * 4. Demo: deposit, rebalance into the pool, withdraw, downgrade, exit_market, restore.
 * 5. Collateral desk and its demo: lend, borrow, downgrade, liquidate, restore.
 * 6. Turns on the ratings upgrade delay, then hands admin, keeper and rater roles to the persistent keeper key.
 *
 * Writes every contract ID and transaction hash to lib/deployments.testnet.json.
 *
 * Env: WASM_DIR (Mercury WASMs), BLEND_WASM_DIR (Blend WASMs), RPC_URL (optional),
 * KEEPER_PUBLIC (optional, else read from lib/keeper.json).
 */
import { PROFILES } from "../lib/assets/profiles";
import { LTV_BPS, rateAsset } from "../lib/assets/score";
import { DESK_ASSETS, price14 } from "../lib/assets/desk";
import { randomBytes, createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  Address,
  Asset,
  BASE_FEE,
  Contract,
  Keypair,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
  hash,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

const RPC_URL = process.env.RPC_URL ?? "https://soroban-testnet.stellar.org";
const PASS = Networks.TESTNET;
const WASM_DIR = process.env.WASM_DIR ?? "../../contracts/target/wasm32v1-none/release";
const BLEND_WASM_DIR = process.env.BLEND_WASM_DIR ?? "./blend-wasm";
const OUT = path.resolve(import.meta.dirname, "../lib/deployments.testnet.json");
const KEEPER_FILE = path.resolve(import.meta.dirname, "../lib/keeper.json");

function keeperPublic(): string | null {
  if (process.env.KEEPER_PUBLIC) return process.env.KEEPER_PUBLIC;
  try {
    const k = JSON.parse(readFileSync(KEEPER_FILE, "utf8")) as { public?: string };
    return k.public && StrKey.isValidEd25519PublicKey(k.public) ? k.public : null;
  } catch {
    return null;
  }
}

const server = new rpc.Server(RPC_URL);
const UNIT = 10_000_000n;

const record = {
  network: "testnet",
  deployed: false,
  deployedAt: "",
  note: "Test tokens are faucet tokens anyone can claim. BLND is issued by the deploy script. Price feeds are mock_feed contracts with pinned reference prices. The demo downgrades are set by the script; after handover, grades come from the live rater.",
  /** Settings a reader would otherwise have to look up onchain. Seconds. */
  params: { upgradeDelay: 3_600, vaultMaxRatingAge: 86_400, deskMaxRatingAge: 30 * 86_400 },
  /** Hash of the contract sources and this script (scripts/source-hash.sh). A deployment is skipped when it is unchanged. */
  source: process.env.SOURCE_HASH ?? "",
  /** SHA-256 of each uploaded WASM, as the network stores it. CI rebuilds the contracts and compares. */
  wasm: {} as Record<string, string>,
  keeper: null as string | null,
  desk: null as null | { assets: Record<string, string> },
  accounts: {} as Record<string, string>,
  contracts: {} as Record<string, string>,
  transactions: [] as { label: string; hash: string }[],
};

// ---------- ScVal helpers ----------

const u32 = (n: number) => xdr.ScVal.scvU32(n);
const u64 = (n: number | bigint) => nativeToScVal(BigInt(n), { type: "u64" });
const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" });
const addr = (id: string) => new Address(id).toScVal();
const str = (s: string) => nativeToScVal(s, { type: "string" });
const bool = (b: boolean) => xdr.ScVal.scvBool(b);
const bytes = (b: Buffer) => xdr.ScVal.scvBytes(b);
const vec = (items: xdr.ScVal[]) => xdr.ScVal.scvVec(items);
const enumVariant = (name: string, ...values: xdr.ScVal[]) => xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(name), ...values]);
/** A #[contracttype] struct: a map with symbol keys in sorted order. */
const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(
    Object.keys(fields)
      .sort()
      .map((k) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: fields[k] })),
  );

// ---------- transaction helpers ----------

async function fund(kp: Keypair) {
  const res = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`);
  if (!res.ok) throw new Error(`friendbot failed for ${kp.publicKey()}: ${res.status}`);
}

async function send(kp: Keypair, op: xdr.Operation, label: string, soroban = true) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const account = await server.getAccount(kp.publicKey());
      let tx = new TransactionBuilder(account, { fee: soroban ? "10000000" : BASE_FEE, networkPassphrase: PASS })
        .addOperation(op)
        .setTimeout(180)
        .build();
      if (soroban) tx = await server.prepareTransaction(tx);
      tx.sign(kp);
      const sent = await server.sendTransaction(tx);
      if (sent.status === "ERROR") throw new Error(`${label}: send error ${sent.errorResult?.toXDR("base64") ?? ""}`);
      const res = await server.pollTransaction(sent.hash, { attempts: 90, sleepStrategy: () => 1000 });
      if (res.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`${label}: ${res.status}`);
      console.log(`ok   ${label}  ${sent.hash}`);
      return { hash: sent.hash, value: "returnValue" in res && res.returnValue ? scValToNative(res.returnValue) : undefined };
    } catch (e) {
      console.log(`warn ${label} attempt ${attempt}: ${(e as Error).message}`);
      if (attempt === 3) throw e;
      await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }
  throw new Error("unreachable");
}

async function invoke(kp: Keypair, contract: string, fn: string, args: xdr.ScVal[], label = `${fn}`, keep = false) {
  const r = await send(kp, new Contract(contract).call(fn, ...args), label);
  if (keep) record.transactions.push({ label, hash: r.hash });
  return r.value;
}

/** Read-only call through simulation. */
async function view(contract: string, fn: string, args: xdr.ScVal[], source: Keypair) {
  const account = await server.getAccount(source.publicKey());
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: PASS })
    .addOperation(new Contract(contract).call(fn, ...args))
    .setTimeout(60)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${fn}: ${sim.error}`);
  return sim.result ? scValToNative(sim.result.retval) : undefined;
}

async function upload(kp: Keypair, file: string) {
  const wasm = readFileSync(file);
  const r = await send(kp, Operation.uploadContractWasm({ wasm }), `upload ${path.basename(file)}`);
  const wasmHash = Buffer.from(r.value as Uint8Array);
  record.wasm[path.basename(file, ".wasm")] = wasmHash.toString("hex");
  return wasmHash;
}

async function deploy(kp: Keypair, wasmHash: Buffer, args: xdr.ScVal[], label: string, salt = randomBytes(32)) {
  const r = await send(
    kp,
    Operation.createCustomContract({ address: Address.fromString(kp.publicKey()), wasmHash, salt, constructorArgs: args }),
    `deploy ${label}`,
  );
  const id = r.value as string;
  record.contracts[label] = id;
  return id;
}

function contractIdFor(deployer: string, salt: Buffer) {
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: hash(Buffer.from(PASS)),
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({ address: Address.fromString(deployer).toScAddress(), salt }),
      ),
    }),
  );
  return StrKey.encodeContract(hash(preimage.toXDR()));
}

// ---------- main ----------


async function publishAsset(kp: Keypair, ratings: string, desk: string, token: string, grade: number, score: number, label: string, keep = false) {
  return invoke(kp, ratings, "publish", [
    struct({
      grade: u32(grade),
      inputs_hash: bytes(createHash("sha256").update(`asset ${token} ${grade} ${score}`).digest()),
      market: struct({ asset: addr(token), pool: addr(desk) }),
      score: u32(score),
      version: u32(2),
    }),
  ], label, keep);
}

async function main() {
  const issuer = Keypair.random();
  const deployer = Keypair.random(); // admin, keeper and rater for the demo
  const user = Keypair.random();
  const borrower = Keypair.random(); // gives the pool and the desk real utilization
  await Promise.all([fund(issuer), fund(deployer), fund(user), fund(borrower)]);
  record.accounts = { issuer: issuer.publicKey(), deployer: deployer.publicKey(), demoUser: user.publicKey(), borrower: borrower.publicKey() };
  const D = deployer.publicKey();

  // 1. Tokens. Mercury WASMs are uploaded first because test USDC is one of them.
  const mw = (n: string) => path.join(WASM_DIR, `${n}.wasm`);
  const usdcHash = await upload(deployer, mw("test_usdc"));
  const feedHash = await upload(deployer, mw("mock_feed"));
  const guardHash = await upload(deployer, mw("price_guard"));
  const ratingsHash = await upload(deployer, mw("mercury_ratings"));
  const vaultHash = await upload(deployer, mw("mercury_vault"));
  const adapterHash = await upload(deployer, mw("blend_adapter"));
  await deploy(deployer, await upload(deployer, mw("session")), [], "Session guard");

  const USDC = await deploy(deployer, usdcHash, [addr(D), str("Mercury Test USDC"), str("USDC")], "Test USDC");
  const blndAsset = new Asset("BLND", issuer.publicKey());
  await send(issuer, Operation.createStellarAssetContract({ asset: blndAsset }), "asset contract BLND");
  const BLND = blndAsset.contractId(PASS);
  record.contracts["Test BLND"] = BLND;

  await send(deployer, Operation.changeTrust({ asset: blndAsset }), "trust BLND deployer", false);
  await send(issuer, Operation.payment({ destination: D, asset: blndAsset, amount: "2001000" }), "pay BLND", false);
  // 50,025 for the Comet pool plus 90,000 of other suppliers in the lending pool.
  await invoke(deployer, USDC, "mint", [addr(D), i128(140_025n * UNIT)], "mint USDC deployer");

  // 2. Blend
  const bw = (n: string) => path.join(BLEND_WASM_DIR, `${n}.wasm`);
  const emitterHash = await upload(deployer, bw("emitter"));
  const cometHash = await upload(deployer, bw("comet"));
  const backstopHash = await upload(deployer, bw("backstop"));
  const factoryHash = await upload(deployer, bw("pool_factory"));
  const poolHash = await upload(deployer, bw("pool"));

  const emitter = await deploy(deployer, emitterHash, [], "Blend emitter");
  const comet = await deploy(deployer, cometHash, [], "Comet BLND:USDC");
  await invoke(deployer, comet, "init", [
    addr(D),
    vec([addr(BLND), addr(USDC)]),
    vec([i128(8_000_000n), i128(2_000_000n)]),
    vec([i128(1_000n * UNIT), i128(25n * UNIT)]),
    i128(30_000n),
  ], "comet init");
  await invoke(deployer, comet, "join_pool", [
    i128(199_900n * UNIT),
    vec([i128(2_000_000n * UNIT), i128(50_000n * UNIT)]),
    addr(D),
  ], "comet join");

  const factorySalt = randomBytes(32);
  const factoryId = contractIdFor(D, factorySalt);
  const backstop = await deploy(
    deployer,
    backstopHash,
    [addr(comet), addr(emitter), addr(BLND), addr(USDC), addr(factoryId), vec([])],
    "Blend backstop",
  );
  const factory = await deploy(
    deployer,
    factoryHash,
    [struct({ backstop: addr(backstop), blnd_id: addr(BLND), pool_hash: bytes(poolHash) })],
    "Blend pool factory",
    factorySalt,
  );
  if (factory !== factoryId) throw new Error(`pool factory landed at ${factory}, expected ${factoryId}`);
  await invoke(deployer, emitter, "initialize", [addr(BLND), addr(backstop), addr(comet)], "emitter init");

  // Pool oracle: a mock feed with 7 decimals.
  const poolOracle = await deploy(deployer, feedHash, [addr(D), u32(7)], "Pool oracle (mock)");
  await invoke(deployer, poolOracle, "pin", [enumVariant("Stellar", addr(USDC)), i128(UNIT)], "oracle price USDC");
  // Test XLM: the collateral a borrower posts, so the pool lends and pays a rate.
  const TXLM = await deploy(deployer, usdcHash, [addr(D), str("Mercury Test XLM"), str("tXLM")], "Test XLM");
  const XLM_PRICE = (UNIT * 11n) / 100n; // 0.11 USD
  await invoke(deployer, poolOracle, "pin", [enumVariant("Stellar", addr(TXLM)), i128(XLM_PRICE)], "oracle price tXLM");

  const pool = (await invoke(deployer, factory, "deploy", [
    addr(D),
    str("Mercury Testnet Pool"),
    bytes(randomBytes(32)),
    addr(poolOracle),
    u32(1_000_000),
    u32(4),
    i128(UNIT),
  ], "deploy pool", true)) as string;
  record.contracts["Blend pool"] = pool;

  const reserveConfig = struct({
    c_factor: u32(9_500_000),
    decimals: u32(7),
    enabled: bool(true),
    index: u32(0),
    l_factor: u32(9_500_000),
    max_util: u32(9_500_000),
    r_base: u32(100_000),
    r_one: u32(500_000),
    r_three: u32(15_000_000),
    r_two: u32(5_000_000),
    reactivity: u32(20),
    supply_cap: i128(100_000_000n * UNIT),
    util: u32(7_500_000),
  });
  await invoke(deployer, pool, "queue_set_reserve", [addr(USDC), reserveConfig], "queue USDC reserve");
  await invoke(deployer, pool, "set_reserve", [addr(USDC)], "set USDC reserve");
  // Collateral only: a liability factor of zero means it cannot be borrowed.
  const xlmConfig = struct({
    c_factor: u32(7_500_000),
    decimals: u32(7),
    enabled: bool(true),
    index: u32(1),
    l_factor: u32(0),
    max_util: u32(9_500_000),
    r_base: u32(100_000),
    r_one: u32(500_000),
    r_three: u32(15_000_000),
    r_two: u32(5_000_000),
    reactivity: u32(20),
    supply_cap: i128(100_000_000n * UNIT),
    util: u32(7_500_000),
  });
  await invoke(deployer, pool, "queue_set_reserve", [addr(TXLM), xlmConfig], "queue tXLM reserve");
  await invoke(deployer, pool, "set_reserve", [addr(TXLM)], "set tXLM reserve");
  await invoke(deployer, backstop, "deposit", [addr(D), addr(pool), i128(50_000n * UNIT)], "backstop deposit", true);
  await invoke(deployer, pool, "set_status", [u32(3)], "pool leave setup");
  await invoke(deployer, pool, "update_status", [], "pool activate", true);

  // Other suppliers: 90,000 USDC so the vault is a small share of the market.
  await invoke(deployer, pool, "submit", [
    addr(D),
    addr(D),
    addr(D),
    vec([struct({ address: addr(USDC), amount: i128(90_000n * UNIT), request_type: u32(0) })]),
  ], "seed pool supply", true);

  // A borrower posts 1,200,000 test XLM (132,000 USD) and borrows 60,000 USDC: about two thirds of the market.
  await invoke(deployer, TXLM, "mint", [addr(borrower.publicKey()), i128(1_200_000n * UNIT)], "mint tXLM borrower");
  await invoke(borrower, pool, "submit", [
    addr(borrower.publicKey()),
    addr(borrower.publicKey()),
    addr(borrower.publicKey()),
    vec([
      struct({ address: addr(TXLM), amount: i128(1_200_000n * UNIT), request_type: u32(2) }),
      struct({ address: addr(USDC), amount: i128(60_000n * UNIT), request_type: u32(4) }),
    ]),
  ], "borrower posts test XLM and borrows 60,000 USDC from the pool", true);

  // 3. Mercury
  const feedA = await deploy(deployer, feedHash, [addr(D), u32(14)], "Price feed A (mock)");
  const feedB = await deploy(deployer, feedHash, [addr(D), u32(14)], "Price feed B (mock)");
  const ONE14 = 100_000_000_000_000n;
  await invoke(deployer, feedA, "pin", [enumVariant("Stellar", addr(USDC)), i128(ONE14)], "feed A price");
  await invoke(deployer, feedB, "pin", [enumVariant("Stellar", addr(USDC)), i128(ONE14 + ONE14 / 2000n)], "feed B price");
  const guard = await deploy(deployer, guardHash, [addr(D)], "Price Guard");
  await invoke(deployer, guard, "set_config", [
    addr(USDC),
    struct({
      feeds: vec([
        struct({ asset: enumVariant("Stellar", addr(USDC)), oracle: addr(feedA) }),
        struct({ asset: enumVariant("Stellar", addr(USDC)), oracle: addr(feedB) }),
      ]),
      max_age: u64(86_400),
      max_spread_bps: u32(100),
      min_feeds: u32(2),
    }),
  ], "guard config", true);
  const guarded = await view(guard, "price", [addr(USDC)], deployer);
  console.log("guarded USDC price", guarded);

  const ratings = await deploy(deployer, ratingsHash, [addr(D), addr(D)], "Mercury Ratings");

  const tiers = [
    { label: "Prime vault", name: "Mercury Prime USDC", symbol: "mPRIME", floor: 5, maxMarket: 3_500, maxShare: 1_000, buffer: 500 },
    { label: "Core vault", name: "Mercury Core USDC", symbol: "mCORE", floor: 4, maxMarket: 4_000, maxShare: 1_000, buffer: 500 },
    { label: "Yield vault", name: "Mercury Yield USDC", symbol: "mYIELD", floor: 3, maxMarket: 5_000, maxShare: 1_500, buffer: 300 },
  ];
  const vaults: Record<string, string> = {};
  for (const t of tiers) {
    const v = await deploy(deployer, vaultHash, [
      addr(D),
      addr(D),
      struct({
        asset: addr(USDC),
        buffer_bps: u32(t.buffer),
        floor: u32(t.floor),
        max_market_bps: u32(t.maxMarket),
        max_rating_age: u64(record.params.vaultMaxRatingAge),
        max_share_bps: u32(t.maxShare),
        ratings: addr(ratings),
      }),
      str(t.name),
      str(t.symbol),
    ], t.label);
    const adapter = await deploy(deployer, adapterHash, [addr(v), addr(USDC)], `${t.label} Blend adapter`);
    await invoke(deployer, v, "register_market", [addr(pool), addr(adapter)], `register pool in ${t.label}`);
    vaults[t.label] = v;
  }

  const publish = (grade: number, score: number, label: string) =>
    invoke(deployer, ratings, "publish", [
      struct({
        grade: u32(grade),
        inputs_hash: bytes(createHash("sha256").update(`testnet demo ${pool} ${grade} ${score}`).digest()),
        market: struct({ asset: addr(USDC), pool: addr(pool) }),
        score: u32(score),
        version: u32(1),
      }),
    ], label, true);

  // 4. Demo on the Core vault (floor BBB).
  const core = vaults["Core vault"];
  await publish(5, 74, "publish grade A");
  await invoke(user, USDC, "faucet", [addr(user.publicKey())], "user claims 1,000 test USDC from the faucet", true);
  await invoke(user, core, "deposit", [addr(user.publicKey()), i128(1_000n * UNIT)], "user deposits 1,000 USDC into Core", true);
  await invoke(deployer, core, "rebalance", [
    vec([struct({ amount: i128(400n * UNIT), market: addr(pool) })]),
  ], "keeper moves 400 USDC into the pool", true);
  // Vault shares carry three more decimals than USDC.
  await invoke(user, core, "withdraw", [addr(user.publicKey()), i128(700n * UNIT * 1_000n)], "user withdraws 700, vault pulls from the pool", true);
  await publish(2, 44, "downgrade to B");
  await invoke(user, core, "exit_market", [addr(pool)], "anyone exits the downgraded market", true);
  await publish(5, 74, "restore grade A");

  // 5. Collateral desk: USDC loans against tokenized assets, sized by grade.
  const deskHash = await upload(deployer, mw("mercury_desk"));
  const desk = await deploy(deployer, deskHash, [
    addr(D),
    struct({
      guard: addr(guard),
      liq_bonus_bps: u32(300),
      liq_buffer_bps: u32(500),
      ltv_bps: vec(LTV_BPS.map((v) => u32(v))),
      // Asset grades change with an issuer's terms, not by the hour. Thirty days lets the testnet desk keep
      // lending through a keeper outage. Vaults, which follow market grades, accept one day.
      max_rating_age: u64(record.params.deskMaxRatingAge),
      rate_bps: u32(600),
      ratings: addr(ratings),
      usdc: addr(USDC),
    }),
  ], "Collateral desk");
  const deskAssets: Record<string, string> = {};
  for (const a of DESK_ASSETS) {
    const r = rateAsset(PROFILES.find((p) => p.symbol === a.symbol)!);
    const token = await deploy(deployer, usdcHash, [addr(D), str(`Mercury Test ${a.symbol}`), str(`t${a.symbol}`)], `Test ${a.symbol}`);
    deskAssets[a.symbol] = token;
    const p = price14(a.price);
    await invoke(deployer, feedA, "pin", [enumVariant("Stellar", addr(token)), i128(p)], `feed A ${a.symbol}`);
    await invoke(deployer, feedB, "pin", [enumVariant("Stellar", addr(token)), i128(p + p / 4000n)], `feed B ${a.symbol}`);
    await invoke(deployer, guard, "set_config", [
      addr(token),
      struct({
        feeds: vec([
          struct({ asset: enumVariant("Stellar", addr(token)), oracle: addr(feedA) }),
          struct({ asset: enumVariant("Stellar", addr(token)), oracle: addr(feedB) }),
        ]),
        max_age: u64(86_400),
        max_spread_bps: u32(100),
        min_feeds: u32(2),
      }),
    ], `guard config ${a.symbol}`);
    await invoke(deployer, desk, "add_asset", [addr(token)], `desk accepts t${a.symbol}`);
    await publishAsset(deployer, ratings, desk, token, r.gradeIndex, r.score, `grade t${a.symbol} ${r.grade}`);
  }
  record.desk = { assets: deskAssets };

  // Desk demo: lend, borrow against tUSDY, downgrade, liquidate.
  const usdy = deskAssets.USDY;
  await invoke(deployer, USDC, "mint", [addr(D), i128(60_000n * UNIT)], "mint desk liquidity");
  await invoke(deployer, desk, "lend", [addr(D), i128(50_000n * UNIT)], "lender supplies 50,000 USDC to the desk", true);
  await invoke(user, usdy, "faucet", [addr(user.publicKey())], "user claims 1,000 tUSDY", true);
  await invoke(user, desk, "post", [addr(user.publicKey()), addr(usdy), i128(1_000n * UNIT)], "user posts 1,000 tUSDY", true);
  await invoke(user, desk, "borrow", [addr(user.publicKey()), i128(800n * UNIT)], "user borrows 800 USDC at the AA limit", true);
  await publishAsset(deployer, ratings, desk, usdy, 4, 62, "downgrade tUSDY to BBB", true);
  await invoke(deployer, desk, "liquidate", [addr(D), addr(user.publicKey()), addr(usdy), i128(200n * UNIT)], "anyone liquidates part of the loan above the new line", true);
  const r = rateAsset(PROFILES.find((p) => p.symbol === "USDY")!);
  await publishAsset(deployer, ratings, desk, usdy, r.gradeIndex, r.score, `restore tUSDY to ${r.grade}`, true);

  // A larger loan, so the desk's lenders earn a visible rate: 30,000 USDC against 40,000 tUSDY.
  await invoke(deployer, usdy, "mint", [addr(borrower.publicKey()), i128(40_000n * UNIT)], "mint tUSDY borrower");
  await invoke(borrower, desk, "post", [addr(borrower.publicKey()), addr(usdy), i128(40_000n * UNIT)], "borrower posts 40,000 tUSDY");
  await invoke(borrower, desk, "borrow", [addr(borrower.publicKey()), i128(30_000n * UNIT)], "borrower takes 30,000 USDC from the desk", true);

  // From here on a raised grade waits an hour before contracts act on it. A cut still applies at once.
  await invoke(deployer, ratings, "set_upgrade_delay", [u64(record.params.upgradeDelay)], "turn on the one hour upgrade delay", true);

  // 6. Hand every role to the persistent keeper, so the live rater and keeper can sign.
  const K = keeperPublic();
  if (K) {
    await fetch(`https://friendbot.stellar.org/?addr=${K}`).catch(() => undefined);
    record.keeper = K;
    await invoke(deployer, ratings, "set_rater", [addr(K)], "hand rater role to keeper");
    await invoke(deployer, ratings, "set_admin", [addr(K)], "hand ratings admin to keeper");
    for (const [label, v] of Object.entries(vaults)) {
      await invoke(deployer, v, "set_keeper", [addr(K)], `hand ${label} keeper role`);
      await invoke(deployer, v, "set_admin", [addr(K)], `hand ${label} admin`);
    }
    await invoke(deployer, guard, "set_admin", [addr(K)], "hand Price Guard admin");
    for (const feed of [poolOracle, feedA, feedB]) {
      await invoke(deployer, feed, "set_admin", [addr(K)], `hand feed admin ${feed.slice(0, 6)}`);
    }
    await invoke(deployer, USDC, "set_admin", [addr(K)], "hand test USDC admin");
    await invoke(deployer, desk, "set_admin", [addr(K)], "hand desk admin");
    for (const [sym, t] of Object.entries(deskAssets)) await invoke(deployer, t, "set_admin", [addr(K)], `hand t${sym} admin`);
    console.log(`handed roles to ${K}`);
  } else {
    console.log("no keeper key configured; roles stay with this run's deployer");
  }

  const allocations = await view(core, "allocations", [], deployer);
  const total = await view(core, "total_assets", [], deployer);
  console.log("core allocations", allocations, "total", total);

  record.deployed = true;
  record.deployedAt = new Date().toISOString();
  writeFileSync(OUT, JSON.stringify(record, null, 2) + "\n");
  console.log(`wrote ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  // Keep what was deployed so a failed run can still be inspected.
  writeFileSync(OUT.replace(".json", ".partial.json"), JSON.stringify(record, null, 2) + "\n");
  process.exit(1);
});
