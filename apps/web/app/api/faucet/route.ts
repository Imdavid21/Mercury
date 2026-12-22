import { NextResponse } from "next/server";
import { StrKey } from "@stellar/stellar-sdk";
import { addr, i128, invoke, view } from "@/lib/chain/soroban";
import { keypair } from "@/lib/keeper/run";
import { TESTNET } from "@/lib/testnet";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const UNIT = 10_000_000n;
const AMOUNT = 1_000n * UNIT;
/** An account already holding this much test USDC gets no more, which keeps the faucet from being drained. */
const CEILING = 5_000n * UNIT;
const recent = new Map<string, number>();

/**
 * Test funds in one step: the keeper, which administers every test token, mints 1,000 test USDC and 1,000 of each
 * collateral token to the account. The person signs nothing.
 */
export async function POST(req: Request) {
  const kp = keypair();
  if (!kp) return NextResponse.json({ error: "The faucet is not configured." }, { status: 503 });
  const { to } = (await req.json().catch(() => ({}))) as { to?: string };
  if (!to || !(StrKey.isValidEd25519PublicKey(to) || StrKey.isValidContract(to))) {
    return NextResponse.json({ error: "That is not a Stellar account address." }, { status: 400 });
  }
  const last = recent.get(to) ?? 0;
  if (Date.now() - last < 60_000) return NextResponse.json({ error: "Test funds were just sent. Try again in a minute." }, { status: 429 });
  recent.set(to, Date.now());

  const usdc = TESTNET.contracts["Test USDC"];
  const tokens = [usdc, ...Object.values(TESTNET.desk?.assets ?? {})].filter(Boolean) as string[];
  try {
    const held = await view<bigint>(usdc, "balance", [addr(to)], kp.publicKey()).catch(() => 0n);
    if (held >= CEILING) return NextResponse.json({ error: "This account already has plenty of test USDC." }, { status: 429 });
    const hashes: string[] = [];
    const started = Date.now();
    // One mint per token. They share the keeper as source account, so they go one after another.
    for (const t of tokens) hashes.push(await invoke(kp, t, "mint", [addr(to), i128(AMOUNT)]));
    console.info("[mercury] faucet", JSON.stringify({ to, minted: tokens.length, ms: Date.now() - started }));
    return NextResponse.json({ ok: true, minted: tokens.length, hash: hashes[hashes.length - 1] });
  } catch (e) {
    recent.delete(to);
    const m = (e as Error)?.message ?? String(e);
    console.error("[mercury] faucet failed", JSON.stringify({ to, error: m.slice(0, 500) }));
    return NextResponse.json({ error: m.length > 200 ? `${m.slice(0, 200)}…` : m }, { status: 502 });
  }
}
