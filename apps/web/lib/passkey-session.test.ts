import { beforeEach, describe, expect, it, vi } from "vitest";
import { Address, Keypair, xdr } from "@stellar/stellar-sdk";
import { TESTNET, deskId, usdcId } from "./testnet";
import { askEveryTime, countCalls, openSession, sessionContracts, sessionRefused, setAskEveryTime } from "./passkey-session";

const guard = "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F";
const box = new Map<string, string>();

beforeEach(() => {
  box.clear();
  TESTNET.contracts["Session guard"] = guard;
  const localStorage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v), removeItem: (k: string) => box.delete(k) };
  vi.stubGlobal("window", { localStorage, dispatchEvent: () => true });
});

const save = (over = {}) => box.set("mercury:passkey-session", JSON.stringify({ account: "me", secret: "S", ruleId: 1, guard, endsAt: 1_000, ...over }));

describe("passkey sessions", () => {
  it("counts only a live session of this account and this deployment", () => {
    save();
    expect(openSession("me", 999)?.ruleId).toBe(1);
    expect(openSession("me", 1_000)).toBeNull();
    expect(openSession("someone else", 0)).toBeNull();
    save({ guard: "an older guard" });
    expect(openSession("me", 0)).toBeNull();
    box.set("mercury:passkey-session", "not json");
    expect(openSession("me", 0)).toBeNull();
  });

  it("ends the session when asked to ask every time", () => {
    save();
    setAskEveryTime(true);
    expect(askEveryTime()).toBe(true);
    expect(box.has("mercury:passkey-session")).toBe(false);
    setAskEveryTime(false);
    expect(askEveryTime()).toBe(false);
  });

  it("names every contract an action touches, and no account", () => {
    const list = sessionContracts();
    expect(list).toContain(deskId());
    expect(list).toContain(usdcId());
    // The testnet pool takes test XLM, which the desk does not.
    expect(list).toContain(TESTNET.contracts["Test XLM"]);
    expect(new Set(list).size).toBe(list.length);
    expect(list.every((c) => c.startsWith("C"))).toBe(true);
  });

  it("approves the call and the transfer under it", () => {
    const call = (subs: xdr.SorobanAuthorizedInvocation[] = []) =>
      new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
          new xdr.InvokeContractArgs({ contractAddress: Address.fromString(Keypair.random().publicKey()).toScAddress(), functionName: "f", args: [] }),
        ),
        subInvocations: subs,
      });
    expect(countCalls(call())).toBe(1);
    expect(countCalls(call([call(), call([call()])]))).toBe(4);
  });

  it("tells a refused key from a call that failed", () => {
    expect(sessionRefused(new Error("HostError: Error(Auth, InvalidAction)"))).toBe(true);
    expect(sessionRefused(new Error("HostError: Error(Contract, #10)"))).toBe(false);
  });
});
