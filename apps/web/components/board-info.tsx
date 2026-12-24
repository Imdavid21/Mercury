import { Info } from "./info";

/** What the board's dots and words mean. */
export function BoardInfo({ children }: { children?: React.ReactNode }) {
  return (
    <Info label="About this table" href="/docs/methodology">
      <span className="block">
        <b className="text-fg">SDF standards.</b> One dot for each area, in order: first-loss capital, oracle design, stress, concentration, roles, audits,
        incidents. Green is met, amber partly, red not met, grey not readable.
      </span>
      <span className="mt-3 block">
        <b className="text-fg">Quantum.</b> Whether a quantum computer could forge the keys that control the market.
      </span>
      {children}
    </Info>
  );
}
