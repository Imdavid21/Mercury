import { fromUnits7 } from "./format";
import { TESTNET, poolId, usdcId } from "./testnet";

/** The testnet Blend pool Mercury's vaults lend into, used directly: lend USDC, or borrow it against test XLM. */
export const POOL_ASSETS = { USDC: usdcId(), XLM: TESTNET.contracts["Test XLM"] };

export const REQ = { lend: 0, withdraw: 1, lock: 2, unlock: 3, borrow: 4, repay: 5 } as const;
export const request = (kind: keyof typeof REQ, address: string, amount: bigint) => ({ address, amount, request_type: REQ[kind] });
/** Above any balance. The pool pays out what is there and no more. */
export const EVERYTHING = 10n ** 18n;

/** Share of the collateral's borrowing power a new loan uses. The rest is room for the price to fall. */
export const COMFORT = 0.7;
const RATE = 1e12;

type Reader = <T>(contract: string, method: string, args: Record<string, unknown>) => Promise<T>;
interface Reserve {
  config: { index: number; c_factor: number; l_factor: number };
  data: { b_rate: bigint; d_rate: bigint };
}
type Entries = [number, bigint][] | Record<string, bigint>;
export const entry = (m: Entries | undefined, index: number) => BigInt((Array.isArray(m) ? m.find(([k]) => Number(k) === index)?.[1] : m?.[String(index)]) ?? 0n);

export interface PoolAccount {
  cash: number;
  xlm: number;
  lent: number;
  locked: number;
  debt: number;
  /** USDC one locked XLM lets you owe, before the pool liquidates. */
  power: number;
}

export async function readPool(read: Reader, who: string): Promise<PoolAccount> {
  const pool = poolId();
  const { USDC, XLM } = POOL_ASSETS;
  const oracle = TESTNET.contracts["Pool oracle (mock)"];
  const [cash, xlm, u, x, pos, price] = await Promise.all([
    read<bigint>(USDC, "balance", { id: who }),
    read<bigint>(XLM, "balance", { id: who }),
    read<Reserve>(pool, "get_reserve", { asset: USDC }),
    read<Reserve>(pool, "get_reserve", { asset: XLM }),
    read<{ supply: Entries; collateral: Entries; liabilities: Entries }>(pool, "get_positions", { address: who }),
    read<{ price: bigint } | undefined>(oracle, "lastprice", { asset: { tag: "Stellar", values: [XLM] } }),
  ]);
  const scaled = (n: bigint, rate: bigint) => (fromUnits7(n) * Number(rate)) / RATE;
  return {
    cash: fromUnits7(cash),
    xlm: fromUnits7(xlm),
    lent: scaled(entry(pos.supply, u.config.index), u.data.b_rate),
    locked: scaled(entry(pos.collateral, x.config.index), x.data.b_rate),
    debt: scaled(entry(pos.liabilities, u.config.index), u.data.d_rate),
    power: price ? fromUnits7(price.price) * (Number(x.config.c_factor) / 1e7) * (Number(u.config.l_factor) / 1e7) : 0,
  };
}

/** XLM to lock so that owing `debt` uses only the comfortable share of the limit. */
export const lockFor = (a: PoolAccount, debt: number) => (a.power > 0 ? Math.max(0, debt / (a.power * COMFORT) - a.locked) : Infinity);
/** The most that can be borrowed with all the XLM the account has. */
export const roomFor = (a: PoolAccount) => Math.max(0, (a.xlm + a.locked) * a.power * COMFORT - a.debt);
