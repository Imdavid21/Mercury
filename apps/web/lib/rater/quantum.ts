import { short } from "./score";
import type { CheckStatus, MarketInputs } from "./types";

/**
 * Could someone with a quantum computer take over this market? The question is who holds the admin role and what
 * signs for it. A classic Stellar address is its Ed25519 public key, so there is nothing left to hide from such a
 * machine. A contract can be written to check a post-quantum signature. This is reported beside the grade and does
 * not change it.
 */
export interface QuantumCheck {
  status: CheckStatus;
  label: string;
  detail: string;
}

export function quantumCheck(i: Pick<MarketInputs, "admin" | "control">): QuantumCheck {
  const c = i.control;
  if (!i.admin || !c || c.kind === "unknown") return { status: "unknown", label: "Not read", detail: "Mercury has not read who holds the admin role." };
  if (c.kind === "locked") return { status: "pass", label: "No key to break", detail: "No key can sign for the admin role, so breaking one changes nothing." };
  if (i.admin.startsWith("G")) {
    const many = c.kind === "multisig" ? ` All ${c.threshold} keys it needs are of that kind.` : "";
    return { status: "fail", label: "Exposed", detail: `The admin is classic account ${short(i.admin)}, which signs with Ed25519. Its public key can be read by anyone.${many}` };
  }
  if (c.kind === "contract") return { status: "unknown", label: "Not readable", detail: `The admin is contract ${short(i.admin)}. Mercury cannot tell what signs for it.` };
  return {
    status: "partial",
    label: "Can migrate",
    detail: `The admin is contract ${short(i.admin)}, and a contract can check post-quantum signatures. Mercury found no sign that this one does yet.`,
  };
}
