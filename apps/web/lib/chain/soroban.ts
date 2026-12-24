import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

export const TESTNET_RPC = process.env.STELLAR_TESTNET_RPC ?? "https://soroban-testnet.stellar.org";
export const TESTNET_PASSPHRASE = Networks.TESTNET;

export const server = () => new rpc.Server(TESTNET_RPC);

export const u32 = (n: number) => xdr.ScVal.scvU32(n);
export const u64 = (n: number | bigint) => nativeToScVal(BigInt(n), { type: "u64" });
export const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" });
export const addr = (id: string) => new Address(id).toScVal();
export const bytes = (b: Buffer) => xdr.ScVal.scvBytes(b);
export const vec = (items: xdr.ScVal[]) => xdr.ScVal.scvVec(items);
export const enumVariant = (name: string, ...values: xdr.ScVal[]) =>
  xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(name), ...values]);
/** A #[contracttype] struct: a map with symbol keys in sorted order. */
export const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(
    Object.keys(fields)
      .sort()
      .map((k) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: fields[k] })),
  );

/**
 * Read-only call through simulation. Nothing is sent, so the source account is only named, never looked up.
 * The public RPC turns requests away when it is busy, so one that gets no answer is asked again.
 */
export async function view<T = unknown>(contract: string, fn: string, args: xdr.ScVal[], source: string): Promise<T> {
  const s = server();
  const tx = new TransactionBuilder(new Account(source, "0"), { fee: BASE_FEE, networkPassphrase: TESTNET_PASSPHRASE })
    .addOperation(new Contract(contract).call(fn, ...args))
    .setTimeout(60)
    .build();
  const ask = async (left: number): Promise<rpc.Api.SimulateTransactionResponse> => {
    try {
      return await s.simulateTransaction(tx);
    } catch (e) {
      if (left === 0) throw e;
      await new Promise((ok) => setTimeout(ok, 1200 / left));
      return ask(left - 1);
    }
  };
  const sim = await ask(3);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${fn}: ${sim.error}`);
  return (sim.result ? scValToNative(sim.result.retval) : undefined) as T;
}

/** Sign and submit one contract call, waiting for the result. */
export async function invoke(kp: Keypair, contract: string, fn: string, args: xdr.ScVal[]) {
  const s = server();
  const account = await s.getAccount(kp.publicKey());
  let tx = new TransactionBuilder(account, { fee: "10000000", networkPassphrase: TESTNET_PASSPHRASE })
    .addOperation(new Contract(contract).call(fn, ...args))
    .setTimeout(120)
    .build();
  tx = await s.prepareTransaction(tx);
  tx.sign(kp);
  const sent = await s.sendTransaction(tx);
  if (sent.status === "ERROR") throw new Error(`${fn}: rejected on submit`);
  const res = await s.pollTransaction(sent.hash, { attempts: 40, sleepStrategy: () => 1000 });
  if (res.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`${fn}: ${res.status}`);
  return sent.hash;
}
