/** One-step test funds: the server mints test USDC and every collateral token to the account. No signature. */
export async function getTestFunds(to: string): Promise<string> {
  const res = await fetch("/api/faucet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to }), signal: AbortSignal.timeout(240_000) });
  const body = (await res.json().catch(() => ({}))) as { hash?: string; error?: string };
  if (!res.ok || !body.hash) throw new Error(body.error ?? "Test funds could not be sent. Try again shortly.");
  return body.hash;
}
