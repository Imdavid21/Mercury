"use client";

import { motion } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useState } from "react";
import { snappy } from "./ui";

export type Net = "mainnet" | "testnet";

/**
 * Which network the screen is on. Every page opens on the network its product runs on, so nobody lands on real
 * money by accident, and the switch in the header always tells the truth about what a button will touch.
 */
const HOME: Record<string, Net> = { "/": "mainnet", "/borrow": "testnet", "/earn": "testnet" };
const Ctx = createContext<{ net: Net | null; setNet: (n: Net) => void }>({ net: null, setNet: () => undefined });
export const useNetwork = () => useContext(Ctx);

export function NetworkProvider({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? "/";
  const router = useRouter();
  const [chosen, setChosen] = useState<{ path: string; net: Net } | null>(null);
  const switches = path in HOME;
  // Accounts are testnet accounts. Reports and docs belong to neither, so they show no switch.
  const net = switches ? (chosen?.path === path ? chosen.net : HOME[path]) : path === "/account" ? "testnet" : null;
  const setNet = (n: Net) => (switches ? setChosen({ path, net: n }) : router.push(n === "mainnet" ? "/" : "/earn"));
  return <Ctx.Provider value={{ net, setNet }}>{children}</Ctx.Provider>;
}

const LABEL: Record<Net, string> = { mainnet: "Mainnet", testnet: "Testnet" };
const DOT: Record<Net, string> = { mainnet: "bg-good", testnet: "bg-weak" };

export function NetworkSwitch() {
  const { net, setNet } = useNetwork();
  if (!net) return null;
  const other: Net = net === "mainnet" ? "testnet" : "mainnet";
  return (
    <>
      <div className="hidden rounded-full p-1 ring-1 ring-line-2 lg:inline-flex" role="radiogroup" aria-label="Network">
        {(["mainnet", "testnet"] as const).map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={net === n}
            onClick={() => setNet(n)}
            className={`relative rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors ${net === n ? "text-fg" : "text-fg-3 hover:text-fg"}`}
          >
            {net === n && <motion.span layoutId="network" className="absolute inset-0 rounded-full bg-fill-2" transition={snappy} />}
            <span className="relative flex items-center gap-1.5">
              <i className={`size-1.5 rounded-full transition-colors ${net === n ? DOT[n] : "bg-fill-2"}`} aria-hidden />
              {LABEL[n]}
            </span>
          </button>
        ))}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={net === "testnet"}
        aria-label={`On ${LABEL[net]}. Switch to ${LABEL[other]}`}
        onClick={() => setNet(other)}
        className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold ring-1 ring-line-2 lg:hidden"
      >
        <i className={`size-1.5 rounded-full ${DOT[net]}`} aria-hidden />
        {LABEL[net]}
      </button>
    </>
  );
}

/** Shows one of two views, by network. Both are rendered on the server and swapped here. */
export function ByNetwork({ mainnet, testnet }: { mainnet: React.ReactNode; testnet: React.ReactNode }) {
  const { net } = useNetwork();
  return <>{net === "testnet" ? testnet : mainnet}</>;
}

export function SwitchTo({ to, children }: { to: Net; children: React.ReactNode }) {
  const { setNet } = useNetwork();
  return (
    <button type="button" onClick={() => setNet(to)} className="btn btn-primary">
      {children}
    </button>
  );
}
