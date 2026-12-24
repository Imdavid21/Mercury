/**
 * Adds up everything that happened on Mercury's testnet contracts since they were deployed, from the events the
 * contracts emitted, and writes lib/stats.testnet.json.
 *
 * Simulated use is kept apart: accounts made by scripts/simulate.ts (lib/simulated.testnet.json) and the ones the
 * deploy script used count as simulated. Browser test accounts cannot be told apart from anyone else's.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Account, Address, BASE_FEE, Contract, Keypair, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { addUp, readEvent, type Done, type Venue } from "../lib/chain-stats";
import { TESTNET, TESTNET_PASSPHRASE, TESTNET_RPC, VAULTS, deskAssets, deskId, poolId, usdcId, vaultId } from "../lib/testnet";

const LIB = path.resolve(import.meta.dirname, "../lib");
const server = new rpc.Server(TESTNET_RPC);
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function patient<T>(ask: () => Promise<T>): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await ask();
    } catch (e) {
      if (i >= 8 || /ledger range/i.test(String((e as Error)?.message))) throw e;
      await wait(1_000 * i);
    }
  }
}

async function view(contract: string, method: string, ...args: xdr.ScVal[]) {
  const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), "0"), { fee: BASE_FEE, networkPassphrase: TESTNET_PASSPHRASE })
    .addOperation(new Contract(contract).call(method, ...args))
    .setTimeout(60)
    .build();
  const sim = await patient(() => server.simulateTransaction(tx));
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) throw new Error(`${method} on ${contract} did not answer`);
  return scValToNative(sim.result.retval);
}

/** USD for one unit of every token that can move. */
async function prices() {
  const out = new Map<string, number>([[usdcId(), 1]]);
  for (const id of Object.values(deskAssets())) {
    const p = (await view(TESTNET.contracts["Price Guard"], "price", new Address(id).toScVal())) as { price: bigint; decimals: number };
    out.set(id, Number(p.price) / 10 ** Number(p.decimals));
  }
  const xlm = TESTNET.contracts["Test XLM"];
  const oracle = TESTNET.contracts["Pool oracle (mock)"];
  const asset = xdr.ScVal.scvVec([nativeToScVal("Stellar", { type: "symbol" }), new Address(xlm).toScVal()]);
  const [p, decimals] = [(await view(oracle, "lastprice", asset)) as { price: bigint }, (await view(oracle, "decimals")) as number];
  out.set(xlm, Number(p.price) / 10 ** Number(decimals));
  return out;
}

async function main() {
  const deployedAt = TESTNET.deployedAt!;
  const venues: { name: string; address: string; kind: Venue }[] = [
    ...VAULTS.map((v) => ({ name: v.label as string, address: vaultId(v.label), kind: "vault" as const })),
    { name: "Collateral desk", address: deskId(), kind: "desk" },
    { name: "Blend pool", address: poolId(), kind: "pool" },
  ];
  const tokens = [usdcId(), ...Object.values(deskAssets()), TESTNET.contracts["Test XLM"]];
  const kinds = new Map<string, Venue>([...venues.map((v) => [v.address, v.kind] as const), ...tokens.map((t) => [t, "token"] as const)]);
  // The vaults' adapters lend into the pool too. That is a vault moving money already counted as a deposit.
  const internal = new Set(Object.values(TESTNET.contracts));
  const price = await prices();

  // The first ledger that closed after the deployment. `deployedAt` is written when the deploy script ends, so this
  // leaves out the deploy script's own transactions.
  const since = Date.parse(deployedAt);
  const health = await patient(() => server.getHealth());
  const tip = health.latestLedger;
  const start = Math.max(health.oldestLedger + 20, tip - Math.ceil((Date.now() - since) / 4_000) - 200);
  const cut = start === health.oldestLedger + 20;

  const ids = [...kinds.keys()];
  const filters: rpc.Api.EventFilter[] = [];
  for (let i = 0; i < ids.length; i += 5) filters.push({ type: "contract", contractIds: ids.slice(i, i + 5) });

  const done: Done[] = [];
  let first = 0;
  let cursor: string | undefined;
  let pages = 0;
  for (;;) {
    const res = await patient(() => server.getEvents(cursor ? { filters, cursor, limit: 1_000 } : { filters, startLedger: start, limit: 1_000 }));
    pages++;
    for (const ev of res.events) {
      const t = Date.parse(ev.ledgerClosedAt);
      if (cut && !first && t > since + 60_000) throw new Error("The network no longer keeps events back to this deployment, so a new count would be short. The last file stays.");
      if (t < since) {
        first ||= -1;
        continue;
      }
      if (first <= 0) first = ev.ledger;
      const contract = String(ev.contractId ?? "");
      const venue = kinds.get(contract);
      if (!venue) continue;
      const read = readEvent(venue, ev.topic.map((s) => scValToNative(s)), scValToNative(ev.value));
      if (!read || internal.has(read.account)) continue;
      const each = price.get(read.asset ?? (venue === "token" ? contract : usdcId()));
      if (each === undefined) throw new Error(`No price for ${read.asset}`);
      done.push({ id: ev.id, hash: ev.txHash, t, venue: contract, action: read.action, account: read.account, usd: (Number(read.units) / 1e7) * each });
    }
    // A page can be empty and still move the cursor along. The ledger is the top half of the cursor's first number.
    const at = res.cursor ? Number(BigInt(res.cursor.split("-")[0]) >> 32n) : tip;
    if (!res.cursor || res.cursor === cursor || (!res.events.length && at >= tip)) break;
    cursor = res.cursor;
  }

  const file = path.join(LIB, "simulated.testnet.json");
  const made = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as { deployedAt: string; accounts: string[] }) : null;
  const simulated = new Set([...(made?.deployedAt === deployedAt ? made.accounts : []), ...Object.values(TESTNET.accounts ?? {})]);
  const stats = addUp(done, simulated, venues, { generatedAt: Date.now(), deployedAt, fromLedger: Math.max(first, start), toLedger: tip });
  writeFileSync(path.join(LIB, "stats.testnet.json"), JSON.stringify(stats, null, 1) + "\n");
  console.log(`${pages} pages of events, ${done.length} actions`);
  console.log(JSON.stringify({ ...stats, latest: stats.latest.length }, null, 1));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
