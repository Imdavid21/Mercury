/**
 * Many testnet accounts using Mercury at once, the way people use a lending market: saving, lending, borrowing at
 * different levels of risk, looping, paying back and leaving.
 *
 * Every step is an ordinary signed transaction against the deployed contracts, held to the same limits as anyone
 * else's. Test tokens come from the public faucet, 1,000 per account. Keys live in memory and die with the run.
 * Only the public keys are written, to lib/simulated.testnet.json, so this use is never mistaken for people.
 *
 *   ACCOUNTS=120 MINUTES=15 SEED=mercury PAUSE=5 pnpm --filter web simulate
 *
 * LIVE=1 is the slow version for running all day: a few transactions a minute, at a pace that wanders at random,
 * with quiet spells and rushes, and loans paid back before the accounts leave.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Account, Address, BASE_FEE, Contract, Keypair, Operation, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { REQ } from "../lib/test-pool";
import { TESTNET, TESTNET_PASSPHRASE, TESTNET_RPC, VAULTS, deskAssets, deskId, poolId, usdcId, vaultId } from "../lib/testnet";

const ACCOUNTS = Number(process.env.ACCOUNTS || 120);
const MINUTES = Number(process.env.MINUTES || 15);
const PAUSE = Number(process.env.PAUSE || 5);
const SEED = process.env.SEED || "mercury";
const LIVE = process.env.LIVE === "1";
const PER_FUNDER = 45;
const START_XLM = "200";
/** Left for everyone else who opens the testnet site: cash in the desk, and room in the pool. */
const DESK_CASH_KEPT = 8_000;
const DESK_USE = 0.85;
const POOL_USE = 0.72;

const server = new rpc.Server(TESTNET_RPC);
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const UNIT = 1e7;
/** Running totals here are ordinary numbers, a hair off the chain's whole units. Ask for a hair less than all of it. */
const units = (n: number) => BigInt(Math.max(0, Math.floor(n * UNIT) - 2));
const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" });
const addr = (id: string) => new Address(id).toScVal();

// ---------- chance, the same for the same seed ----------

function dice(seed: string) {
  let h = 2_166_136_261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16_777_619);
  const roll = () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  return { roll, between: (a: number, b: number) => a + roll() * (b - a), pick: <T>(xs: readonly T[]) => xs[Math.floor(roll() * xs.length)], chance: (p: number) => roll() < p };
}
type Dice = ReturnType<typeof dice>;

// ---------- talking to a busy public node ----------

const tally = { landed: 0, failed: 0, refused: 0, expired: 0, tooBusy: 0, limited: 0, network: 0 };
const why = new Map<string, number>();
const note = (reason: string) => why.set(reason, (why.get(reason) ?? 0) + 1);

/** Requests a second. Halves its speed when the node says to slow down, and creeps back up. */
const TOP_SPEED = LIVE ? 10 : 60;
let speed = Math.min(40, TOP_SPEED);
let next = 0;
async function ask<T>(call: () => Promise<T>): Promise<T> {
  for (let i = 1; ; i++) {
    const now = Date.now();
    next = Math.max(next + 1_000 / speed, now);
    if (next > now) await wait(next - now);
    try {
      const r = await call();
      speed = Math.min(TOP_SPEED, speed + 0.02);
      return r;
    } catch (e) {
      const text = `${(e as { response?: { status?: number } })?.response?.status ?? ""} ${(e as Error)?.message ?? e}`;
      if (/\b429\b|too many|rate limit/i.test(text)) {
        tally.limited++;
        speed = Math.max(5, speed * 0.7);
      } else tally.network++;
      if (i >= 8) throw e;
      await wait(500 * 2 ** Math.min(i, 5) * (0.5 + Math.random()));
    }
  }
}

const nobody = Keypair.random().publicKey();
async function view<T>(contract: string, method: string, ...args: xdr.ScVal[]): Promise<T> {
  const tx = new TransactionBuilder(new Account(nobody, "0"), { fee: BASE_FEE, networkPassphrase: TESTNET_PASSPHRASE })
    .addOperation(new Contract(contract).call(method, ...args))
    .setTimeout(60)
    .build();
  const sim = await ask(() => server.simulateTransaction(tx));
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) throw new Error(`${method}: ${rpc.Api.isSimulationError(sim) ? sim.error.split("\n")[0] : "no answer"}`);
  return scValToNative(sim.result.retval) as T;
}

/** One account. It sends one transaction at a time and waits for it before the next. */
class Lane {
  private source: Account | null = null;
  private seen = 0;
  readonly id: string;
  constructor(private readonly key: Keypair) {
    this.id = key.publicKey();
  }

  /** Sends a call and returns what the contract returned, or null when the contract would refuse it or it failed. */
  async call(contract: string, method: string, ...args: xdr.ScVal[]): Promise<{ value: unknown } | null> {
    const op = new Contract(contract).call(method, ...args);
    for (let attempt = 1; attempt <= 3; attempt++) {
      const sent = await this.once(op, method);
      if (sent !== "again") return sent;
    }
    return null;
  }

  private async once(op: xdr.Operation, method: string): Promise<{ value: unknown } | null | "again"> {
    this.source ??= await ask(() => server.getAccount(this.id));
    // Building a transaction moves the sequence number on, so build on a copy until this one is really sent.
    const base = new Account(this.id, this.source.sequenceNumber());
    const raw = new TransactionBuilder(base, { fee: "5000", networkPassphrase: TESTNET_PASSPHRASE }).addOperation(op).setTimeout(75).build();

    let sim: rpc.Api.SimulateTransactionResponse;
    for (let i = 1; ; i++) {
      sim = await ask(() => server.simulateTransaction(raw));
      // Some nodes run a ledger or two behind and have not seen this account's last step.
      if (Number(sim.latestLedger) >= this.seen && (rpc.Api.isSimulationSuccess(sim) || i >= 2)) break;
      if (i >= 12) break;
      await wait(1_200);
    }
    if (!rpc.Api.isSimulationSuccess(sim)) {
      tally.refused++;
      const error = rpc.Api.isSimulationError(sim) ? sim.error : "";
      note(`${method} refused: ${/Error\([^)]*\)/.exec(error)?.[0] ?? error.slice(0, 80)}`);
      return null;
    }
    // Others move the same balances between the dry run and the ledger, so ask for a little more room than it used.
    const r = sim.transactionData.build().resources;
    sim.transactionData.setResources(Math.ceil(Number(r.instructions) * 1.25), Math.ceil(Number(r.diskReadBytes) * 1.2) + 500, Math.ceil(Number(r.writeBytes) * 1.2) + 500);
    const fee = (BigInt(sim.minResourceFee) * 14n) / 10n + 20_000n;
    sim.transactionData.setResourceFee(fee);
    const tx = rpc.assembleTransaction(raw, sim).build();
    tx.sign(this.key);
    const hash = Buffer.from(tx.hash()).toString("hex");

    for (let i = 1; ; i++) {
      const res = await ask(() => server.sendTransaction(tx));
      if (res.status === "PENDING" || res.status === "DUPLICATE") break;
      if (res.status === "TRY_AGAIN_LATER" && i < 10) {
        tally.tooBusy++;
        await wait(2_500 + Math.random() * 3_000);
        continue;
      }
      note(`${method} not accepted: ${res.status} ${res.errorResult?.result?.type ?? ""}`);
      this.source = null;
      await wait(4_000);
      return "again";
    }
    const giveUp = Date.now() + 100_000;
    await wait(4_000);
    while (Date.now() < giveUp) {
      const got = await ask(() => server.getTransaction(hash));
      if (got.status === rpc.Api.GetTransactionStatus.NOT_FOUND) {
        await wait(1_500);
        continue;
      }
      this.source = base;
      this.seen = got.ledger;
      if (got.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        tally.landed++;
        return { value: got.returnValue ? scValToNative(got.returnValue) : null };
      }
      tally.failed++;
      note(`${method} failed onchain`);
      return "again";
    }
    tally.expired++;
    this.source = null;
    return "again";
  }
}

// ---------- the market everyone shares ----------

const DESK = deskId();
const POOL = poolId();
const USDC = usdcId();
const XLM = TESTNET.contracts["Test XLM"];
const FUNDS = Object.entries(deskAssets()).map(([symbol, id]) => ({ symbol, id }));
const vaults = VAULTS.map((v) => ({ name: v.name, id: vaultId(v.label) }));

const market = { deskCash: 0, deskDebt: 0, poolLent: 0, poolOwed: 0, ltv: new Map<string, number>(), price: new Map<string, number>(), xlm: 0 };

async function look() {
  interface Reserve {
    config: { c_factor: number; l_factor: number };
    data: { b_rate: bigint; d_rate: bigint; b_supply: bigint; d_supply: bigint };
  }
  const [cash, debt, usdc] = await Promise.all([view<bigint>(DESK, "cash"), view<bigint>(DESK, "total_debt"), view<Reserve>(POOL, "get_reserve", addr(USDC))]);
  market.deskCash = Number(cash) / UNIT;
  market.deskDebt = Number(debt) / UNIT;
  market.poolLent = (Number(usdc.data.b_supply) / UNIT) * (Number(usdc.data.b_rate) / 1e12);
  market.poolOwed = (Number(usdc.data.d_supply) / UNIT) * (Number(usdc.data.d_rate) / 1e12);
  return usdc;
}

async function learn() {
  const usdc = await look();
  for (const f of FUNDS) {
    market.ltv.set(f.id, Number(await view<number>(DESK, "ltv_of", addr(f.id))) / 10_000);
    const p = await view<{ price: bigint; decimals: number }>(TESTNET.contracts["Price Guard"], "price", addr(f.id));
    market.price.set(f.id, Number(p.price) / 10 ** Number(p.decimals));
  }
  const oracle = TESTNET.contracts["Pool oracle (mock)"];
  const asset = xdr.ScVal.scvVec([nativeToScVal("Stellar", { type: "symbol" }), addr(XLM)]);
  const p = await view<{ price: bigint }>(oracle, "lastprice", asset);
  const decimals = Number(await view<number>(oracle, "decimals"));
  const x = await view<typeof usdc>(POOL, "get_reserve", addr(XLM));
  market.xlm = (Number(p.price) / 10 ** decimals) * (Number(x.config.c_factor) / UNIT) * (Number(usdc.config.l_factor) / UNIT);
}

const deskRoom = () => Math.max(0, Math.min(market.deskCash - DESK_CASH_KEPT, DESK_USE * (market.deskCash + market.deskDebt) - market.deskDebt));
const poolRoom = () => Math.max(0, POOL_USE * market.poolLent - market.poolOwed);
/** How much can leave the pool before it passes the same line. */
const poolSlack = () => Math.max(0, market.poolLent - market.poolOwed / POOL_USE);

// ---------- one account's money ----------

class Person extends Lane {
  usdc = 0;
  shares = new Map<string, bigint>();
  deskShares = 0n;
  held = new Map<string, number>();
  posted = new Map<string, number>();
  debt = 0;
  lent = 0;
  locked = 0;
  poolDebt = 0;
  constructor(key: Keypair, readonly d: Dice) {
    super(key);
  }

  /** After a refusal, start again from what the chain says this account holds. */
  override async call(contract: string, method: string, ...args: xdr.ScVal[]) {
    const r = await super.call(contract, method, ...args);
    if (!r) await this.refreshCash();
    return r;
  }

  async claim(token: string) {
    if (!(await this.call(token, "faucet", addr(this.id)))) return;
    if (token === USDC) this.usdc += 1_000;
    else this.held.set(token, (this.held.get(token) ?? 0) + 1_000);
  }
  async refreshCash() {
    this.usdc = Number(await view<bigint>(USDC, "balance", addr(this.id))) / UNIT;
  }
  async give(to: Person, amount: number) {
    if (amount < 1 || amount > this.usdc) return;
    if (await this.call(USDC, "transfer", addr(this.id), addr(to.id), i128(units(amount)))) this.usdc -= amount;
  }

  async deposit(vault: string, amount: number) {
    if (amount < 1 || amount > this.usdc) return;
    const r = await this.call(vault, "deposit", addr(this.id), i128(units(amount)));
    if (!r) return;
    this.usdc -= amount;
    this.shares.set(vault, (this.shares.get(vault) ?? 0n) + (r.value as bigint));
  }
  async withdraw(vault: string, part: number) {
    const have = this.shares.get(vault) ?? 0n;
    const some = part >= 1 ? have : (have * BigInt(Math.floor(part * 1_000))) / 1_000n;
    if (some <= 0n) return;
    const r = await this.call(vault, "withdraw", addr(this.id), i128(some));
    if (!r) return;
    this.shares.set(vault, have - some);
    this.usdc += Number(r.value as bigint) / UNIT;
  }
  /** Before going for good: pay back what is owed, and take the collateral home. Savings stay where they are. */
  async settle() {
    await this.refreshCash();
    if (this.debt + this.poolDebt > this.usdc) await this.claim(USDC);
    if (this.debt > 0) await this.repay(1);
    for (const asset of this.posted.keys()) await this.takeBack(asset, 0.9);
    if (this.poolDebt > 1) await this.repayPool(1);
    const free = this.poolDebt > 1 ? this.locked - this.poolDebt / 0.8 : this.locked * 0.98;
    if (free > 1 && (await this.pool("unlock", USDC, free))) this.locked -= free;
  }
  inVaults = () => [...this.shares].filter(([, s]) => s > 0n).map(([v]) => v);

  async lendDesk(amount: number) {
    if (amount < 1 || amount > this.usdc) return;
    const r = await this.call(DESK, "lend", addr(this.id), i128(units(amount)));
    if (!r) return;
    this.usdc -= amount;
    market.deskCash += amount;
    this.deskShares += r.value as bigint;
  }
  async leaveDesk(part: number) {
    const some = part >= 1 ? this.deskShares : (this.deskShares * BigInt(Math.floor(part * 1_000))) / 1_000n;
    // Shares have three more decimals than USDC.
    if (some <= 0n || Number(some) / UNIT / 1_000 > deskRoom()) return;
    const r = await this.call(DESK, "redeem", addr(this.id), i128(some));
    if (!r) return;
    this.deskShares -= some;
    this.usdc += Number(r.value as bigint) / UNIT;
    market.deskCash -= Number(r.value as bigint) / UNIT;
  }

  limit = () => [...this.posted].reduce((n, [id, a]) => n + a * (market.price.get(id) ?? 0) * (market.ltv.get(id) ?? 0), 0);
  async post(asset: string, amount: number) {
    const have = this.held.get(asset) ?? 0;
    if (amount < 0.01 || amount > have) return;
    if (!(await this.call(DESK, "post", addr(this.id), addr(asset), i128(units(amount))))) return;
    this.held.set(asset, have - amount);
    this.posted.set(asset, (this.posted.get(asset) ?? 0) + amount);
  }
  /** Take back what the loan does not need, leaving the debt at `risk` of the limit. */
  async takeBack(asset: string, risk: number) {
    const have = this.posted.get(asset) ?? 0;
    const each = (market.price.get(asset) ?? 0) * (market.ltv.get(asset) ?? 0);
    const spare = this.debt <= 0 ? have : each > 0 ? Math.min(have, (this.limit() - this.debt / risk) / each) : 0;
    if (spare < 0.01) return;
    if (!(await this.call(DESK, "unpost", addr(this.id), addr(asset), i128(units(spare))))) return;
    this.posted.set(asset, have - spare);
    this.held.set(asset, (this.held.get(asset) ?? 0) + spare);
  }
  /** Borrow until the debt is `risk` of the limit, as far as the desk has cash to spare. */
  async borrowTo(risk: number) {
    const amount = Math.min(this.limit() * risk - this.debt, deskRoom());
    if (amount < 1) return;
    market.deskCash -= amount;
    market.deskDebt += amount;
    if (await this.call(DESK, "borrow", addr(this.id), i128(units(amount)))) {
      this.debt += amount;
      this.usdc += amount;
    } else {
      market.deskCash += amount;
      market.deskDebt -= amount;
    }
  }
  async repay(part: number) {
    if (this.debt <= 0) return;
    // In full means a little over: interest grows until it lands, and the desk hands the rest back.
    const offer = Math.min(part >= 1 ? this.debt * 1.001 + 0.01 : this.debt * part, this.usdc);
    const sent = Number(units(offer)) / UNIT;
    if (offer < 0.01) return;
    const r = await this.call(DESK, "repay", addr(this.id), addr(this.id), i128(units(offer)));
    if (!r) return;
    const paid = Number(r.value as bigint) / UNIT;
    this.usdc -= paid;
    this.debt = paid < sent ? 0 : Math.max(0, this.debt - paid);
    market.deskCash += paid;
    market.deskDebt -= paid;
  }

  async pool(kind: keyof typeof REQ, asset: string, amount: number) {
    if (amount < 0.01) return false;
    const request = xdr.ScVal.scvVec([
      nativeToScVal({ address: asset, amount: units(amount), request_type: REQ[kind] }, { type: { address: ["symbol", "address"], amount: ["symbol", "i128"], request_type: ["symbol", "u32"] } }),
    ]);
    return !!(await this.call(POOL, "submit", addr(this.id), addr(this.id), addr(this.id), request));
  }
  async lendPool(amount: number) {
    if (amount > this.usdc || !(await this.pool("lend", USDC, amount))) return;
    this.usdc -= amount;
    this.lent += amount;
    market.poolLent += amount;
  }
  async leavePool(part: number) {
    const amount = Math.min(this.lent * part, poolSlack());
    if (!(await this.pool("withdraw", USDC, amount))) return;
    this.usdc += amount;
    this.lent -= amount;
    market.poolLent -= amount;
  }
  async borrowPool(amount: number) {
    const some = Math.min(amount, poolRoom());
    if (some < 1) return false;
    market.poolOwed += some;
    if (!(await this.pool("borrow", USDC, some))) {
      market.poolOwed -= some;
      return false;
    }
    this.poolDebt += some;
    this.usdc += some;
    return true;
  }
  async repayPool(part: number) {
    const amount = Math.min(this.poolDebt * part, this.usdc);
    if (!(await this.pool("repay", USDC, amount))) return;
    this.usdc -= amount;
    this.poolDebt -= amount;
    market.poolOwed -= amount;
  }
}

// ---------- ways to use a lending market ----------

type Life = (p: Person) => Promise<() => Promise<void>>;
/** Who receives test USDC from borrowers, who do not need it: this is how a few accounts come to hold a lot. */
const large: Person[] = [];

const LIVES: Record<string, { share: number; life: Life }> = {
  // Puts most of it away, tops up, takes a little out now and then.
  saver: {
    share: 24,
    life: async (p) => {
      await p.claim(USDC);
      const home = p.d.pick(vaults).id;
      await p.deposit(home, p.usdc * p.d.between(0.3, 0.7));
      return async () => {
        const vault = p.d.chance(0.8) ? home : p.d.pick(vaults).id;
        if (p.usdc > 20 && p.d.chance(0.6)) await p.deposit(vault, p.usdc * p.d.between(0.2, 0.9));
        else await p.withdraw(p.d.pick(p.inVaults()) ?? home, p.d.between(0.05, 0.4));
      };
    },
  },
  // Holds thousands, spreads them, and moves them when it likes another place better.
  large: {
    share: 8,
    life: async (p) => {
      await p.claim(USDC);
      return async () => {
        await p.refreshCash();
        if (p.usdc > 100) {
          if (p.d.chance(0.3)) await p.lendDesk(p.usdc * p.d.between(0.5, 0.95));
          else if (p.d.chance(0.25)) await p.lendPool(p.usdc * p.d.between(0.5, 0.95));
          else await p.deposit(p.d.pick(vaults).id, p.usdc * p.d.between(0.6, 0.98));
        } else if (p.d.chance(0.2)) await p.leaveDesk(p.d.between(0.2, 0.6));
        else if (p.lent > 10 && p.d.chance(0.3)) await p.leavePool(p.d.between(0.3, 0.8));
        else if (p.inVaults().length) await p.withdraw(p.d.pick(p.inVaults()), p.d.between(0.3, 1));
      };
    },
  },
  // Keeps a loan open, some carefully and some close to the limit.
  borrower: {
    share: 24,
    life: async (p) => {
      const risk = p.d.between(0.3, 0.95);
      const mine = FUNDS.filter(() => p.d.chance(0.6));
      if (!mine.length) mine.push(p.d.pick(FUNDS));
      await p.claim(USDC);
      const to = p.d.pick(large);
      if (to) await p.give(to, p.usdc * p.d.between(0.6, 0.9));
      for (const f of mine) {
        await p.claim(f.id);
        await p.post(f.id, 1_000 * p.d.between(0.4, 0.8));
      }
      await p.borrowTo(risk);
      return async () => {
        const f = p.d.pick(mine).id;
        const n = p.d.roll();
        if (n < 0.3) await p.repay(p.d.between(0.15, 0.6));
        else if (n < 0.6) await p.borrowTo(risk * p.d.between(0.85, 1));
        else if (n < 0.72) await p.post(f, (p.held.get(f) ?? 0) * p.d.between(0.3, 0.9));
        else if (n < 0.84) await p.takeBack(f, Math.min(0.96, risk + 0.05));
        else if (p.usdc > 50) await p.deposit(p.d.pick(vaults).id, p.usdc * p.d.between(0.2, 0.6));
        else if (p.inVaults().length) await p.withdraw(p.inVaults()[0], 1);
      };
    },
  },
  // Lends, borrows against it, lends that again, then unwinds.
  looper: {
    share: 14,
    life: async (p) => {
      await p.claim(USDC);
      const turns = 2 + Math.floor(p.d.roll() * 4);
      let depth = 0;
      let out = false;
      return async () => {
        if (!out && depth < turns) {
          const add = p.usdc * 0.95;
          if (await p.pool("lock", USDC, add)) {
            p.usdc -= add;
            p.locked += add;
            market.poolLent += add;
          }
          // Blend lends about 0.90 against USDC. Stay well under it.
          if (!(await p.borrowPool(p.locked * 0.72 - p.poolDebt))) out = true;
          depth++;
          if (depth >= turns) out = true;
        } else if (p.poolDebt > 1) {
          if (p.usdc > 1) await p.repayPool(Math.min(1, p.usdc / p.poolDebt));
          const free = p.poolDebt > 1 ? p.locked - p.poolDebt / 0.8 : p.locked * 0.98;
          if (free > 1 && (await p.pool("unlock", USDC, free))) {
            p.locked -= free;
            p.usdc += free;
            market.poolLent -= free;
          }
        } else {
          out = false;
          depth = 0;
          await p.refreshCash();
        }
      };
    },
  },
  // In and out, all of it, wherever it likes best this minute.
  trader: {
    share: 20,
    life: async (p) => {
      await p.claim(USDC);
      return async () => {
        const [at] = p.inVaults();
        if (at) await p.withdraw(at, 1);
        else if (p.lent > 1) await p.leavePool(0.98);
        else if (p.usdc > 5 && p.d.chance(0.75)) await p.deposit(p.d.pick(vaults).id, p.usdc * p.d.between(0.8, 0.99));
        else await p.lendPool(p.usdc * p.d.between(0.7, 0.95));
      };
    },
  },
  // Short loans, paid back in full, collateral home again.
  repayer: {
    share: 14,
    life: async (p) => {
      const f = p.d.pick(FUNDS).id;
      await p.claim(USDC);
      await p.claim(f);
      return async () => {
        if (p.debt > 0) await p.repay(1);
        else if ((p.posted.get(f) ?? 0) > 1) {
          if (p.d.chance(0.6)) await p.takeBack(f, 1);
          else await p.borrowTo(p.d.between(0.4, 0.9));
        } else {
          await p.post(f, (p.held.get(f) ?? 0) * p.d.between(0.5, 0.99));
          await p.borrowTo(p.d.between(0.4, 0.9));
        }
      };
    },
  },
  // Lends to the pool or the desk directly, without a vault.
  lender: {
    share: 10,
    life: async (p) => {
      await p.claim(USDC);
      const desk = p.d.chance(0.5);
      return async () => {
        if (p.usdc > 20 && p.d.chance(0.65)) await (desk ? p.lendDesk(p.usdc * p.d.between(0.3, 0.9)) : p.lendPool(p.usdc * p.d.between(0.3, 0.9)));
        else await (desk ? p.leaveDesk(p.d.between(0.1, 0.5)) : p.leavePool(p.d.between(0.1, 0.5)));
      };
    },
  },
  // Borrows USDC from the pool against XLM.
  poolBorrower: {
    share: 6,
    life: async (p) => {
      const risk = p.d.between(0.35, 0.85);
      await p.claim(XLM);
      const lock = 1_000 * p.d.between(0.5, 0.95);
      const locked = (await p.pool("lock", XLM, lock)) ? lock : 0;
      return async () => {
        if (p.poolDebt > 1 && p.d.chance(0.5)) await p.repayPool(p.d.between(0.3, 0.95));
        else await p.borrowPool(locked * market.xlm * risk - p.poolDebt);
      };
    },
  },
};

// ---------- pace ----------

/** How fast things happen right now. 1 is ordinary. It drifts, and now and then it goes quiet or everyone comes at once. */
let pace = 1;
async function wander(until: () => boolean) {
  const d = dice(`${SEED}-pace`);
  const bell = () => (d.roll() + d.roll() + d.roll() - 1.5) * 1.2;
  let drift = bell();
  let mood = 1;
  let moodEnds = 0;
  while (!until()) {
    drift = drift * 0.93 + bell() * 0.35;
    if (Date.now() > moodEnds) {
      const n = d.roll();
      mood = n < 0.12 ? 0.12 : n > 0.9 ? d.between(3, 6) : 1;
      moodEnds = Date.now() + d.between(...((mood > 1 ? [2, 9] : mood < 1 ? [8, 35] : [15, 70]) as [number, number])) * 60_000;
    }
    pace = Math.min(8, Math.max(0.08, Math.exp(drift) * mood));
    await wait(60_000);
  }
}
/** Waits a random while. When the pace changes, the rest of the wait changes with it. */
async function rest(d: Dice, end: number) {
  let left = -Math.log(1 - d.roll()) * PAUSE * 1_000;
  while (left > 0 && Date.now() < end) {
    const nap = Math.min(20_000, left / pace);
    await wait(nap);
    left -= nap * pace;
  }
}

// ---------- the run ----------

async function open(keys: Keypair[]) {
  const groups = Math.ceil(keys.length / PER_FUNDER);
  await Promise.all(
    Array.from({ length: groups }, async (_, g) => {
      const funder = Keypair.random();
      for (let i = 1; ; i++) {
        const res = await fetch(`https://friendbot.stellar.org/?addr=${funder.publicKey()}`).catch(() => null);
        if (res?.ok) break;
        if (i >= 6) throw new Error(`friendbot: ${res?.status ?? "no answer"}`);
        await wait(3_000 * i);
      }
      const account = await ask(() => server.getAccount(funder.publicKey()));
      const b = new TransactionBuilder(account, { fee: "1000", networkPassphrase: TESTNET_PASSPHRASE }).setTimeout(120);
      for (const k of keys.slice(g * PER_FUNDER, (g + 1) * PER_FUNDER)) b.addOperation(Operation.createAccount({ destination: k.publicKey(), startingBalance: START_XLM }));
      const tx = b.build();
      tx.sign(funder);
      const sent = await ask(() => server.sendTransaction(tx));
      const res = await server.pollTransaction(sent.hash, { attempts: 60, sleepStrategy: () => 1_000 });
      if (res.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`Opening accounts: ${res.status}`);
    }),
  );
}

function record(ids: string[]) {
  const file = path.resolve(import.meta.dirname, "../lib/simulated.testnet.json");
  const old = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as { deployedAt: string; accounts: string[] }) : null;
  const before = old?.deployedAt === TESTNET.deployedAt ? old!.accounts : [];
  const out = { note: "Accounts opened by scripts/simulate.ts. Their activity is a simulation, not people.", deployedAt: TESTNET.deployedAt, accounts: [...before, ...ids] };
  writeFileSync(file, JSON.stringify(out, null, 1) + "\n");
}

async function main() {
  console.log(`${ACCOUNTS} accounts, ${MINUTES} minutes, seed ${SEED}, contracts deployed ${TESTNET.deployedAt}`);
  await learn();
  console.log("Market", { ...market, ltv: Object.fromEntries(FUNDS.map((f) => [f.symbol, market.ltv.get(f.id)])), price: Object.fromEntries(FUNDS.map((f) => [f.symbol, market.price.get(f.id)])) });

  const keys = Array.from({ length: ACCOUNTS }, () => Keypair.random());
  record(keys.map((k) => k.publicKey()));
  await open(keys);
  console.log("Accounts open.");
  await wait(6_000);

  // Everyone gets a way of using the market, in proportion, then the order is shuffled.
  const total = Object.values(LIVES).reduce((n, l) => n + l.share, 0);
  const deal = dice(SEED);
  let from = 0;
  const kinds = Object.entries(LIVES).flatMap(([name, l]) => {
    const start = Math.round((from / total) * ACCOUNTS);
    from += l.share;
    return Array<string>(Math.round((from / total) * ACCOUNTS) - start).fill(name);
  });
  const order = kinds.map((name) => ({ name, at: deal.roll() })).sort((a, b) => a.at - b.at);
  const people = order.map(({ name }, i) => ({ name, p: new Person(keys[i], dice(`${SEED}-${i}`)) }));
  large.push(...people.filter((x) => x.name === "large").map((x) => x.p));

  const began = Date.now();
  const end = began + MINUTES * 60_000;
  let over = false;
  const steps = new Map<string, number>();
  const watch = (async () => {
    let printed = 0;
    while (!over) {
      await wait(6_000);
      await look().catch(() => null);
      if (Date.now() - printed > (LIVE ? 300_000 : 30_000)) {
        printed = Date.now();
        const s = (Date.now() - began) / 1_000;
        console.log(
          `${s.toFixed(0).padStart(5)}s  landed ${tally.landed} (${(tally.landed / s).toFixed(1)}/s)  failed ${tally.failed}  refused ${tally.refused}  expired ${tally.expired}  busy ${tally.tooBusy}  slowed ${tally.limited}  ${speed.toFixed(0)} req/s  desk ${((100 * market.deskDebt) / (market.deskDebt + market.deskCash)).toFixed(0)}% used  pool ${((100 * market.poolOwed) / market.poolLent).toFixed(0)}% used`,
        );
      }
    }
  })();

  if (LIVE) void wander(() => over);

  /** Mishaps in a row before an account gives up. An all day run has to sit out an outage. */
  const PATIENCE = LIVE ? 12 : 5;
  const broken: string[] = [];
  await Promise.all(
    people.map(async ({ name, p }, i) => {
      // People arrive one by one, not all at once.
      await wait(LIVE ? p.d.roll() * Math.min(40, MINUTES / 3) * 60_000 : (i / people.length) * Math.min(60_000, MINUTES * 6_000));
      let step: (() => Promise<void>) | null = null;
      let trouble = 0;
      while (Date.now() < end && trouble < PATIENCE) {
        try {
          if (!step) step = await LIVES[name].life(p);
          else await step();
          steps.set(name, (steps.get(name) ?? 0) + 1);
          trouble = 0;
        } catch (e) {
          trouble++;
          note(`error: ${String((e as Error)?.message ?? e).slice(0, 100)}`);
          // Never claim twice: a first step that broke halfway starts from what the account holds.
          if (!step) {
            await p.refreshCash().catch(() => null);
          }
          await wait(LIVE ? Math.min(300_000, 5_000 * 2 ** trouble) : 5_000);
        }
        await rest(p.d, end);
      }
      if (LIVE && step) {
        await wait(p.d.roll() * 240_000);
        await p.settle().catch((e: Error) => note(`error leaving: ${String(e.message).slice(0, 80)}`));
      }
      if (trouble >= PATIENCE) broken.push(name);
    }),
  );
  over = true;
  await watch;

  console.log("\nLanded", tally.landed, "of", tally.landed + tally.failed, "that reached a ledger.", tally);
  console.log("Steps by kind", Object.fromEntries(steps));
  console.log("Reasons", Object.fromEntries([...why].sort((a, b) => b[1] - a[1]).slice(0, 25)));
  if (broken.length) console.log(`${broken.length} accounts stopped early:`, broken.join(", "));
  if (tally.landed < ACCOUNTS) throw new Error("Hardly anything landed.");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
