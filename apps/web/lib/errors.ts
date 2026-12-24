/**
 * Contract errors in words. Soroban reports a failed call as "Error(Contract, #N)". The numbers below are the
 * error enums of the desk, vault and test token contracts, in the same order.
 */

const DESK: Record<number, string> = {
  1: "Enter an amount above zero.",
  2: "The desk does not accept that asset.",
  3: "That would take the loan over its limit for this grade.",
  4: "The loan needs that collateral. Repay first, or take back less.",
  5: "The desk does not have that much USDC free right now. Try a smaller amount.",
  6: "That is more than your share of the lending pool.",
  7: "This loan is inside its liquidation line, so it cannot be liquidated.",
  9: "Nothing is owed on this loan.",
};

const VAULT: Record<number, string> = {
  1: "Deposits are paused on this vault.",
  2: "Enter an amount above zero.",
  10: "The vault cannot free that much right now. Try a smaller amount.",
  13: "That is more than you hold in this vault.",
};

const TOKEN: Record<number, string> = {
  1: "That is more than the account holds.",
  4: "Test funds can be claimed once an hour.",
};

const POOL: Record<number, string> = {
  10: "That is more than the account holds.",
  1205: "That would put the loan over its limit. Repay first, or try a smaller amount.",
  1206: "The pool is not taking this kind of request right now.",
  1207: "The pool does not have that much USDC free right now. Try a smaller amount.",
};

function explain(e: unknown, table: Record<number, string>) {
  const m = (e as Error)?.message ?? String(e);
  const code = /Error\(Contract, #(\d+)\)/.exec(m)?.[1];
  if (code && table[Number(code)]) return table[Number(code)];
  if (/Account not found|not found: G/i.test(m)) return "This account has no XLM for fees yet. Stellar testnet's faucet may be slow. Try again in a moment.";
  if (/txBadSeq|tx_bad_seq/i.test(m)) return "Another transaction from this account was still settling. Try again.";
  if (/timeout|timed out|Failed to fetch|NetworkError/i.test(m)) return "Stellar testnet did not answer in time. Try again.";
  if (/reject|denied|cancel|abort|NotAllowed/i.test(m)) return "The request was cancelled.";
  return m.length > 180 ? `${m.slice(0, 180)}…` : m;
}

export const deskError = (e: unknown) => explain(e, DESK);
export const vaultError = (e: unknown) => explain(e, VAULT);
export const tokenError = (e: unknown) => explain(e, TOKEN);
export const poolError = (e: unknown) => explain(e, { ...TOKEN, ...POOL });
