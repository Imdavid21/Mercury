import { describe, expect, it } from "vitest";
import { quantumCheck } from "./quantum";

const G = `G${"A".repeat(55)}`;
const C = `C${"A".repeat(55)}`;

describe("quantum exposure", () => {
  it("calls a classic admin account exposed, multisig or not", () => {
    expect(quantumCheck({ admin: G, control: { kind: "single", label: "Single key" } }).status).toBe("fail");
    const multi = quantumCheck({ admin: G, control: { kind: "multisig", label: "2 of 3 multisig", threshold: 2, signers: 3 } });
    expect(multi.status).toBe("fail");
    expect(multi.detail).toContain("All 2 keys");
  });
  it("never calls a contract admin safe, only able to move", () => {
    expect(quantumCheck({ admin: C, control: { kind: "multisig", label: "4 of 7 multisig" } }).status).toBe("partial");
    expect(quantumCheck({ admin: C, control: { kind: "contract", label: "Contract" } }).status).toBe("unknown");
  });
  it("passes only when no key can sign", () => {
    expect(quantumCheck({ admin: G, control: { kind: "locked", label: "Locked" } }).status).toBe("pass");
  });
  it("says nothing when the admin was not read", () => {
    expect(quantumCheck({ admin: "", control: undefined }).status).toBe("unknown");
  });
});
