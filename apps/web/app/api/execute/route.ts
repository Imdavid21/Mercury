import { StrKey } from "@stellar/stellar-sdk";
import { NextResponse } from "next/server";
import { Refused, calledPool, position, quote, submit } from "@/lib/execute";
import { getLive } from "@/lib/live";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

/**
 * POST { op: "position", pool, account }                         wallet and supplied USDC
 * POST { op: "quote", pool, account, action, amount }            an unsigned, simulated transaction
 * POST { op: "submit", xdr }                                     send a signed one
 */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as Record<string, string> | null;
  if (!b) return no("Send JSON.");
  try {
    const { snap, ready } = await getLive();
    const market = (id: string) => snap.markets.find((m) => m.inputs.pool === id);
    if (b.op === "submit") {
      if (typeof b.xdr !== "string" || b.xdr.length > 60_000) return no("Send a signed transaction.");
      let pool: string | null = null;
      try {
        pool = calledPool(b.xdr);
      } catch {
        return no("That is not a Stellar transaction.");
      }
      if (!pool || !market(pool)) return no("That transaction does not go to a pool on this board.");
      return NextResponse.json(await submit(b.xdr));
    }
    const m = typeof b.pool === "string" ? market(b.pool) : undefined;
    if (!m) return no("Unknown pool.");
    if (typeof b.account !== "string" || !StrKey.isValidEd25519PublicKey(b.account)) return no("Send a Stellar account.");
    if (b.op === "position") {
      const p = await position(m.inputs.pool, b.account);
      return NextResponse.json({ wallet: p.wallet.toString(), supplied: p.supplied.toString() });
    }
    if (b.op === "quote") {
      const { action, amount } = b;
      if (action !== "supply" && action !== "withdraw") return no("Choose supply or withdraw.");
      const all = action === "withdraw" && amount === "all";
      if (!all && !/^[1-9]\d{0,17}$/.test(String(amount))) return no("Enter an amount above zero.");
      // Deposits only go where a deposit works right now. Withdrawals are never blocked here.
      if (action === "supply" && !ready(m)) return no("This market is not taking deposits right now.", 409);
      return NextResponse.json({ ...(await quote(m.inputs.pool, b.account, action, all ? "all" : BigInt(amount))), grade: m.grade });
    }
    return no("Unknown operation.");
  } catch (e) {
    if (e instanceof Refused) return no(e.message, 422);
    console.error("[mercury] execute", e);
    return no("Stellar mainnet did not answer. Nothing was sent. Try again in a moment.", 503);
  }
}
