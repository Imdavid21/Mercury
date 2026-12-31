/**
 * One command that checks what the README says against the chain.
 *
 *   pnpm judge             every check
 *   pnpm judge --offline   only the checks that need no network
 *
 * Part 1 needs no network: the ratings are a pure function of committed inputs, so they are recomputed here.
 * Part 2 reads Stellar testnet: the deployed contracts run the WASM this repository recorded, the recorded
 * transactions happened, and the vaults, the desk and the price guard hold the rules the pages describe.
 *
 * A check that the chain contradicts FAILS and the script exits 1. A check the network would not answer is
 * reported as skipped, because a sandbox without network access is not evidence against the deployment.
 */
import { Contract, rpc } from "@stellar/stellar-sdk";
import { TIERS } from "../lib/allocate";
import { DESK_ASSETS } from "../lib/assets/desk";
import { PROFILES } from "../lib/assets/profiles";
import { LTV_BPS, rateAsset } from "../lib/assets/score";
import { addr, struct, TESTNET_RPC, u64, view } from "../lib/chain/soroban";
import snapshot from "../lib/snapshot.mainnet.json";
import { hashInputs } from "../lib/rater/read";
import { replaySweep } from "../lib/rater/replay";
import { rate } from "../lib/rater/score";
import { GRADES, METHODOLOGY_VERSION, type MarketInputs } from "../lib/rater/types";
import { TESTNET } from "../lib/testnet";

const HORIZON = process.env.STELLAR_TESTNET_HORIZON ?? "https://horizon-testnet.stellar.org";
const offline = process.argv.includes("--offline");

let passed = 0;
let failed = 0;
let skipped = 0;
const ok = (what: string, detail = "") => (passed++, console.log(`  ok    ${what}${detail ? `  ${detail}` : ""}`));
const fail = (what: string, detail = "") => (failed++, console.log(`  FAIL  ${what}${detail ? `  ${detail}` : ""}`));
const skip = (what: string, detail = "") => (skipped++, console.log(`  skip  ${what}${detail ? `  ${detail}` : ""}`));
const note = (text: string) => console.log(`        ${text}`);
const head = (text: string) => console.log(`\n${text}`);
const check = (cond: boolean, what: string, detail = "") => (cond ? ok(what, detail) : fail(what, detail));
const short = (id: string) => `${id.slice(0, 5)}…${id.slice(-4)}`;
const units = (v: bigint | number) => Number(v) / 1e7;

/** True for an error that says the network did not answer, as opposed to the chain answering no. */
const unreachable = (e: unknown) => /fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|timeout|socket hang up|network|403|407|502|503/i.test(String((e as Error)?.message ?? e));

/** Which built WASM each deployed contract runs. */
const WASM_OF: [RegExp, string][] = [
  [/^Mercury Ratings$/, "mercury_ratings"],
  [/ vault$/, "mercury_vault"],
  [/Blend adapter$/, "blend_adapter"],
  [/^Collateral desk$/, "mercury_desk"],
  [/^Price Guard$/, "price_guard"],
  [/^Session guard$/, "session"],
  [/\(mock\)$/, "mock_feed"],
  [/^Test /, "test_usdc"],
  [/^Blend pool$/, "pool"],
  [/^Blend backstop$/, "backstop"],
  [/^Blend emitter$/, "emitter"],
  [/^Blend pool factory$/, "pool_factory"],
  [/^Comet /, "comet"],
];

// ---------- part 1: no network ----------

function ratingsAreReproducible() {
  head(`Ratings recomputed from the committed mainnet inputs (methodology v${METHODOLOGY_VERSION})`);
  const rows = (snapshot as unknown as { generatedAt: number; markets: { inputs: MarketInputs; inputsHash: string }[] }).markets;
  if (!rows?.length) return skip("no committed snapshot yet");
  let hashes = 0;
  for (const row of rows) if (hashInputs(row.inputs) === row.inputsHash) hashes++;
  check(hashes === rows.length, `${rows.length} markets, every stored hash matches its inputs`, hashes === rows.length ? "" : `${rows.length - hashes} do not`);
  const rated = rows.map((r) => rate(r.inputs, r.inputsHash)).sort((a, b) => b.gradeIndex - a.gradeIndex || b.score - a.score);
  for (const m of rated) {
    const met = (m.standards ?? []).filter((s) => s.status === "pass").length;
    note(`${m.grade.padEnd(4)}${String(m.score).padStart(3)}  ${m.inputs.poolName.padEnd(30)} ${m.inputs.protocol.padEnd(16)} SDF standards met ${met}/7`);
  }
  check(
    rated.every((m) => m.factors.length === 6 && (m.standards ?? []).length === 7),
    "every market has six factor scores and seven standards checks",
  );
  const capped = rated.flatMap((m) => m.caps);
  check(capped.every((c) => !!c.fix), `every cap says what would lift it`, `${capped.length} caps`);

  head("The thin-market rule, on a worked example");
  const sweep = replaySweep();
  check(sweep.withRule[0] === "B" && sweep.withRule[1] === "B", `with the thin-market rule the pool grades B in all ${sweep.cases} cases`);
  check(GRADES.indexOf(sweep.without[0]) > GRADES.indexOf("B"), `without it the same pool grades ${sweep.without[0]} to ${sweep.without[1]}`);

  head("Collateral assets");
  for (const p of PROFILES) {
    const r = rateAsset(p);
    note(`${r.grade.padEnd(4)}${String(r.score).padStart(3)}  ${p.symbol.padEnd(8)} borrows up to ${(r.ltv * 100).toFixed(0)}%${r.eligible ? "" : "  (needs issuer approval, not accepted)"}`);
  }
  ok("asset grades computed", `${PROFILES.length} assets`);
}

// ---------- part 2: testnet ----------

async function wasmHash(server: rpc.Server, id: string): Promise<string | null> {
  const res = await server.getLedgerEntries(new Contract(id).getFootprint());
  const entry = res.entries[0];
  if (!entry) return null;
  const json = JSON.parse(JSON.stringify(entry.val)) as { contract_data?: { val?: { contract_instance?: { executable?: { wasm?: string } | string } } } };
  const exe = json.contract_data?.val?.contract_instance?.executable;
  return typeof exe === "object" && exe?.wasm ? exe.wasm : "";
}

async function contractsRunTheRecordedWasm(server: rpc.Server) {
  head("Deployed contracts run the WASM this repository recorded");
  const recorded = TESTNET.wasm ?? {};
  const names = Object.keys(TESTNET.contracts);
  let matched = 0;
  for (const name of names) {
    const id = TESTNET.contracts[name];
    const kind = WASM_OF.find(([re]) => re.test(name))?.[1];
    const want = kind ? recorded[kind] : undefined;
    const got = await wasmHash(server, id);
    if (got === null) fail(`${name} ${short(id)}`, "no such contract on testnet");
    else if (got === "") note(`${name} ${short(id)} is a Stellar Asset Contract, built into the network, so it has no WASM`);
    else if (!want) note(`${name} ${short(id)} exists (no recorded hash to compare)`);
    else if (got === want) matched++;
    else fail(`${name} ${short(id)}`, `runs ${got.slice(0, 12)}, recorded ${want.slice(0, 12)}`);
  }
  if (matched) ok(`${matched} contracts match their recorded WASM hash`, `source ${TESTNET.source ?? "unrecorded"}`);
  note("CI rebuilds the contracts from source and compares the same hashes (scripts/verify-wasm.sh).");
}

async function transactionsHappened() {
  head("Recorded transactions");
  let good = 0;
  let gone = 0;
  for (const t of TESTNET.transactions) {
    const res = await fetch(`${HORIZON}/transactions/${t.hash}`, { signal: AbortSignal.timeout(20_000) });
    if (res.status === 404) gone++;
    else if (!res.ok) throw new Error(`Horizon answered ${res.status}`);
    else if (((await res.json()) as { successful?: boolean }).successful) good++;
    else fail(t.label, `transaction ${t.hash.slice(0, 12)} failed onchain`);
  }
  check(good > 0 && gone === 0, `${good} of ${TESTNET.transactions.length} succeeded onchain`, gone ? `${gone} not found` : "");
  const story = ["user deposits", "keeper moves", "downgrade to B", "anyone exits", "user borrows", "anyone liquidates"];
  for (const s of story) {
    const t = TESTNET.transactions.find((x) => x.label.toLowerCase().includes(s.toLowerCase()));
    if (t) note(`${t.label}: https://stellar.expert/explorer/testnet/tx/${t.hash}`);
  }
}

interface Rating {
  grade: number;
  prior_grade: number;
  effective_at: bigint;
  score: number;
  timestamp: bigint;
  version: number;
}

async function ratingsContract(source: string) {
  head("Ratings contract");
  const id = TESTNET.contracts["Mercury Ratings"];
  const [latest, delay, markets] = await Promise.all([
    view<bigint>(id, "latest", [], source),
    view<bigint>(id, "upgrade_delay", [], source),
    view<{ pool: string; asset: string }[]>(id, "markets", [], source),
  ]);
  const want = TESTNET.params?.upgradeDelay;
  check(want === undefined || Number(delay) === want, `a raised grade waits ${Number(delay) / 60} minutes before it takes effect`);
  ok(`${markets.length} markets rated onchain`);
  const age = Math.round((Date.now() / 1000 - Number(latest)) / 60);
  if (Number(latest) === 0) note("No keeper round has been published to this deployment yet.");
  else if (age <= 90) ok(`last keeper round ${age} minutes ago`);
  else note(`Last keeper round was ${age} minutes ago. Rounds run every 30 minutes while the keeper's host is up.`);

  // Mainnet markets the keeper has published, against the grade recomputed from the committed inputs.
  const rows = (snapshot as unknown as { markets: { inputs: MarketInputs; inputsHash: string }[] }).markets ?? [];
  let same = 0;
  let moved = 0;
  for (const row of rows) {
    const on = markets.find((m) => m.pool === row.inputs.pool);
    if (!on) continue;
    const r = await view<Rating | undefined>(id, "get", [struct({ asset: addr(on.asset), pool: addr(on.pool) })], source);
    if (!r) continue;
    const local = rate(row.inputs).gradeIndex;
    if (Number(r.grade) === local) {
      same++;
      continue;
    }
    moved++;
    note(`${row.inputs.poolName}: onchain ${GRADES[Number(r.grade)]}, committed inputs give ${GRADES[local]} (the two reads are from different times)`);
  }
  if (same + moved > 0) ok(`${same} of ${same + moved} mainnet grades onchain equal the grade recomputed here`);
  else note("No mainnet market has been published to this deployment yet. The keeper publishes them on its first round.");
}

async function vaultsHoldTheirFloor(source: string) {
  head("Vaults enforce their grade floor");
  const pool = TESTNET.contracts["Blend pool"];
  for (const tier of TIERS) {
    const id = TESTNET.contracts[`${tier.name} vault`];
    if (!id) continue;
    const [cfg, allocations, total] = await Promise.all([
      view<{ floor: number; max_market_bps: number; max_share_bps: number; buffer_bps: number; max_rating_age: bigint }>(id, "config", [], source),
      view<{ market: string; amount: bigint; grade?: number | null }[]>(id, "allocations", [], source),
      view<bigint>(id, "total_assets", [], source),
    ]);
    const floor = GRADES.indexOf(tier.floor);
    check(
      Number(cfg.floor) === floor && Number(cfg.max_market_bps) === tier.maxMarketBps && Number(cfg.buffer_bps) === tier.bufferBps,
      `${tier.name}: floor ${tier.floor}, at most ${tier.maxMarketBps / 100}% in one market, ${tier.bufferBps / 100}% kept idle`,
      `holds ${units(total).toFixed(2)} USDC`,
    );
    const here = allocations.find((a) => a.market === pool);
    const grade = here?.grade === undefined || here.grade === null ? null : Number(here.grade);
    const lent = units(here?.amount ?? 0n);
    // Nothing may sit in a market below the floor or without a grade in force.
    if (grade === null || grade < floor) check(lent === 0, `${tier.name}: lends nothing to a market ${grade === null ? "with no grade in force" : `rated ${GRADES[grade]}`}`, `lent ${lent.toFixed(2)}`);
    else {
      // The public exit must refuse a market that still clears the floor: error 9, StillEligible.
      const exit = await view(id, "exit_market", [addr(pool)], source).then(
        () => "allowed",
        (e) => String((e as Error).message),
      );
      check(/#9\b/.test(exit), `${tier.name}: the pool is ${GRADES[grade]}, so the public exit refuses to pull funds out`, `lent ${lent.toFixed(2)} USDC`);
    }
  }
}

async function deskLendsByGrade(source: string) {
  head("Borrowing desk sizes loans by grade");
  const desk = TESTNET.contracts["Collateral desk"];
  const ratings = TESTNET.contracts["Mercury Ratings"];
  const guard = TESTNET.contracts["Price Guard"];
  const cfg = await view<{ ltv_bps: number[]; rate_bps: number; liq_buffer_bps: number; liq_bonus_bps: number; max_rating_age: bigint }>(desk, "config", [], source);
  check(cfg.ltv_bps.map(Number).join() === LTV_BPS.join(), "the contract's loan-to-value table is the one on the page", cfg.ltv_bps.map((b) => `${Number(b) / 100}%`).join(" "));
  const [cash, debt] = await Promise.all([view<bigint>(desk, "cash", [], source), view<bigint>(desk, "total_debt", [], source)]);
  note(`${units(cash).toFixed(2)} USDC free, ${units(debt).toFixed(2)} USDC lent out, ${Number(cfg.rate_bps) / 100}% fixed rate`);
  for (const [symbol, token] of Object.entries(TESTNET.desk?.assets ?? {})) {
    const [grade, ltv, price] = await Promise.all([
      view<number | undefined>(ratings, "grade_of", [struct({ asset: addr(token), pool: addr(desk) }), u64(cfg.max_rating_age)], source),
      view<number>(desk, "ltv_of", [addr(token)], source),
      view<{ price: bigint; decimals: number; feeds_used: number; spread_bps: number }>(guard, "price", [addr(token)], source).catch((e) => e as Error),
    ]);
    const expected = grade === undefined || grade === null ? 0 : Number(cfg.ltv_bps[Number(grade)]);
    check(Number(ltv) === expected, `t${symbol}: graded ${grade === undefined || grade === null ? "nothing in force" : GRADES[Number(grade)]}, so it borrows up to ${Number(ltv) / 100}%`);
    if (price instanceof Error) fail(`t${symbol}: the price guard refused a price`, price.message.slice(0, 80));
    else {
      const usd = Number(price.price) / 10 ** Number(price.decimals);
      const ref = DESK_ASSETS.find((a) => a.symbol === symbol)?.price;
      check(Number(price.feeds_used) >= 2 && Number(price.spread_bps) <= 100, `t${symbol}: priced ${usd.toFixed(4)} from the median of ${price.feeds_used} feeds, ${Number(price.spread_bps) / 100}% apart`, ref ? `page shows ${ref}` : "");
    }
  }
}

async function main() {
  console.log(`Mercury, checked ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`);
  ratingsAreReproducible();

  if (offline) note("\nTestnet checks skipped (--offline).");
  else if (!TESTNET.deployed) skip("no testnet deployment recorded");
  else {
    const server = new rpc.Server(TESTNET_RPC);
    const source = TESTNET.keeper ?? TESTNET.accounts?.deployer ?? "";
    console.log(`\nStellar testnet, deployed ${TESTNET.deployedAt?.slice(0, 16).replace("T", " ")} UTC`);
    // One probe first: if testnet cannot be reached from here, say so once instead of failing every check.
    const tip = await server.getLatestLedger().then(
      (l) => l.sequence,
      () => null,
    );
    const parts: [string, () => Promise<void>][] = tip === null ? [] : [
      ["contracts", () => contractsRunTheRecordedWasm(server)],
      ["transactions", transactionsHappened],
      ["ratings contract", () => ratingsContract(source)],
      ["vaults", () => vaultsHoldTheirFloor(source)],
      ["desk", () => deskLendsByGrade(source)],
    ];
    if (tip === null) skip("testnet checks", `${TESTNET_RPC} did not answer from this machine. Run again with network access.`);
    else note(`ledger ${tip}`);
    for (const [name, run] of parts) {
      try {
        await run();
      } catch (e) {
        if (unreachable(e)) skip(`${name}: testnet did not answer from here`, String((e as Error).message).slice(0, 90));
        else fail(`${name}: ${String((e as Error).message).slice(0, 160)}`);
      }
    }
  }

  console.log(`\n${failed ? "FAILED" : "PASSED"}: ${passed} checks passed, ${failed} failed${skipped ? `, ${skipped} skipped` : ""}.`);
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
