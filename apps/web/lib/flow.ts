// The single next action for each panel. The panels render exactly one primary button from this,
// so a new person is never choosing between four buttons.

export type DeskStep = "signin" | "claim" | "post" | "borrow" | "repay" | "withdraw" | "done";

export interface DeskState {
  signedIn: boolean;
  asset: number; // collateral token in the wallet
  usdc: number; // USDC in the wallet
  posted: number; // collateral posted to the desk
  debt: number;
  limit: number; // total borrow limit at the grade
}

export interface Next<S> {
  step: S;
  amount: number; // suggested amount, 0 when the step takes none
}

const EPS = 1e-7;
const floor7 = (n: number) => Math.floor(n * 1e7 + EPS) / 1e7;

export function deskNext(s: DeskState): Next<DeskStep> {
  if (!s.signedIn) return { step: "signin", amount: 0 };
  if (s.posted < EPS && s.asset < EPS) return { step: "claim", amount: 0 };
  if (s.posted < EPS) return { step: "post", amount: floor7(s.asset) };
  if (s.debt < EPS && s.limit > EPS) return { step: "borrow", amount: floor7(s.limit) };
  if (s.debt >= EPS && s.usdc >= EPS) return { step: "repay", amount: floor7(Math.min(s.debt, s.usdc)) };
  if (s.debt < EPS) return { step: "withdraw", amount: floor7(s.posted) };
  return { step: "done", amount: 0 };
}

export type VaultStep = "signin" | "claim" | "deposit" | "withdraw";

export interface VaultState {
  signedIn: boolean;
  usdc: number;
  deposited: number;
}

export function vaultNext(s: VaultState): Next<VaultStep> {
  if (!s.signedIn) return { step: "signin", amount: 0 };
  if (s.deposited < EPS && s.usdc < EPS) return { step: "claim", amount: 0 };
  if (s.deposited < EPS) return { step: "deposit", amount: floor7(s.usdc) };
  return { step: "withdraw", amount: floor7(s.deposited) };
}
