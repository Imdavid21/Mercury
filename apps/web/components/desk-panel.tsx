"use client";

import { fromUnits7 as num, money } from "@/lib/format";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useState, useSyncExternalStore } from "react";
import { deskError } from "@/lib/errors";
import { deskAssets, deskId, txUrl, usdcId } from "@/lib/testnet";
import { TokenIcon } from "./token-icon";
import { Segmented, spring } from "./ui";
import { useWallet, waitText } from "./wallet/wallet";
import { ExtLink } from "@/components/ext-link";
import { useRefresh } from "@/lib/use-refresh";

const UNIT = 10_000_000n;
const toUnits = (s: string) => {
  const [w, f = ""] = s.trim().split(".");
  if (!/^\d*$/.test(w) || !/^\d*$/.test(f) || (!w && !f)) return null;
  return BigInt(w || "0") * UNIT + BigInt((f + "0000000").slice(0, 7));
};
/** Round down to 7 decimals and print without a trailing zero run, for an amount field. */
const field = (n: number) => (n <= 0 ? "" : String(Math.floor(n * 1e7 + 1e-7) / 1e7));

interface Pos {
  debt: bigint;
  limit: bigint;
  liquidation_line: bigint;
  collateral: { asset: string; amount: bigint; value: bigint; ltv_bps: number }[];
}
type Status = { kind: "idle" } | { kind: "working"; note?: string } | { kind: "done"; label: string; hash: string } | { kind: "error"; message: string };
type Tab = "collateral" | "borrow" | "repay";

export interface DeskAsset {
  grade: string;
  ltv: number;
  /** Reference price in USDC, the one the test feeds carry. */
  price: number;
}

const noSubscribe = () => () => undefined;

/**
 * The borrower's whole loan in one panel. Three tabs, each with one amount and its effect shown before signing.
 * The tab that opens is the next sensible step, but every action stays one click away.
 */
export function DeskPanel({ assets: info, rateBps }: { assets: Record<string, DeskAsset>; rateBps: number | null }) {
  const w = useWallet();
  const assets = deskAssets();
  const symbols = Object.keys(assets);
  const desk = deskId();
  const usdc = usdcId();
  // The page is cached for everyone, so the asset picked by a link (/borrow?asset=USDY) is read in the browser.
  const wanted = useSyncExternalStore(noSubscribe, () => new URLSearchParams(window.location.search).get("asset"), () => null);
  const fromLink = wanted ? symbols.find((s) => s.toLowerCase() === wanted.toLowerCase()) : undefined;
  const [picked, setSym] = useState<string | null>(null);
  const sym = picked ?? fromLink ?? symbols[0] ?? "USDY";
  const [chosenTab, setTab] = useState<Tab | null>(null);
  const [amount, setAmount] = useState("");
  const [pos, setPos] = useState<Pos | null>(null);
  const [bal, setBal] = useState<{ usdc: number; tokens: Record<string, number> } | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const token = assets[sym];

  const refresh = useCallback(async () => {
    if (!w.session || !desk) return;
    const me = w.session.address;
    try {
      const [p, u, ...held] = await Promise.all([
        w.read<Pos>(desk, "position", { who: me }),
        w.read<bigint>(usdc, "balance", { id: me }),
        ...Object.values(assets).map((id) => w.read<bigint>(id, "balance", { id: me })),
      ]);
      setPos(p);
      setBal({ usdc: num(u), tokens: Object.fromEntries(Object.keys(assets).map((s, i) => [s, num(held[i])])) });
    } catch {
      setPos(null);
    }
    // `assets` comes from a constant file and never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, desk, usdc]);

  useRefresh(refresh);

  if (!desk || !token) {
    return <div className="card p-6 text-fg-2">The desk is being deployed to testnet. This panel opens when it is live.</div>;
  }

  const me = w.session?.address ?? "";
  const debt = num(pos?.debt);
  const limit = num(pos?.limit);
  const line = num(pos?.liquidation_line);
  const posted = (s: string) => num(pos?.collateral.find((c) => c.asset === assets[s])?.amount);
  const anyPosted = (pos?.collateral ?? []).some((c) => c.amount > 0n);
  const held = bal?.tokens[sym] ?? 0;
  const cash = bal?.usdc ?? 0;
  const a = info[sym];
  const power = a ? a.price * a.ltv : 0; // USDC of limit one token adds
  const rate = rateBps === null ? null : `${(rateBps / 100).toFixed(2)}%`;
  const busy = status.kind === "working";

  // Open on the next sensible step until the person picks a tab themselves.
  const suggested: Tab = !anyPosted ? "collateral" : debt > 1e-7 ? "repay" : "borrow";
  const tab = chosenTab ?? suggested;
  const pick = (t: Tab) => {
    setTab(t);
    setAmount("");
    setStatus({ kind: "idle" });
  };

  const units = toUnits(amount);
  const n = units ? num(units) : 0;
  const room = Math.max(0, limit - debt);
  // Collateral that can leave while the loan stays inside its limit.
  const free = debt <= 1e-7 ? posted(sym) : power > 0 ? Math.min(posted(sym), room / power) : 0;

  const act = async (label: string, fn: () => Promise<string>) => {
    setStatus({ kind: "working" });
    try {
      const hash = await fn();
      setStatus({ kind: "done", label, hash });
      setAmount("");
      setTab(null);
      await refresh();
    } catch (e) {
      setStatus({ kind: "error", message: deskError(e) });
    }
  };
  const fund = () => act("Test funds added", () => w.fund((note) => setStatus({ kind: "working", note })));

  const state = debt <= 1e-7 ? (anyPosted ? "ready" : "empty") : debt >= line && line > 0 ? "liquidatable" : debt > limit ? "over" : "safe";
  const STATE: Record<typeof state, { text: string; tone: string }> = {
    empty: { text: "No loan", tone: "text-fg-2" },
    ready: { text: "Ready to borrow", tone: "text-brand" },
    safe: { text: "Safe", tone: "text-brand" },
    over: { text: "Over the limit", tone: "text-weak" },
    liquidatable: { text: "Can be liquidated", tone: "text-bad" },
  };
  const scale = Math.max(line, debt, limit, 1) * 1.1;

  return (
    <div className="card p-6 sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-bold tracking-[-0.03em]">Your loan</h2>
          <div className="mt-1 text-[14px] text-fg-2">On testnet, with test tokens</div>
        </div>
        {w.session ? (
          <div className={`text-right text-[15px] font-semibold ${STATE[state].tone}`}>{STATE[state].text}</div>
        ) : (
          rate && (
            <div className="text-right">
              <div className="figure text-[28px] leading-none text-brand">{rate}</div>
              <div className="mt-1.5 text-[14px] text-fg-2">Fixed rate a year</div>
            </div>
          )
        )}
      </div>

      {!w.session ? (
        <div className="mt-6">
          <p className="text-fg-2">Post a tokenized fund, borrow USDC against it, repay, take it back. A demo account does all four in about a minute.</p>
          <button type="button" disabled={w.busy} onClick={() => void w.startDemo()} className="btn btn-primary mt-5 w-full">
            {w.busy ? "Opening a testnet account…" : "Start with a demo account"}
          </button>
          <button type="button" onClick={w.openDialog} className="btn btn-secondary mt-2.5 w-full">
            Use a passkey or a wallet
          </button>
          {w.error && (
            <p role="alert" className="mt-4 rounded-lg bg-bad-tint px-4 py-3 text-[15px] text-bad">
              {w.error}
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="mt-6">
            <div className="flex justify-between gap-3 text-[14px] text-fg-2">
              <span>
                Borrowed <b className="num font-semibold text-fg">{money(debt)}</b> of {money(limit)} USDC
              </span>
              <span className="text-right">Liquidation above {money(line)}</span>
            </div>
            <div className="relative mt-2.5 h-3 overflow-hidden rounded-full bg-fill" aria-hidden>
              <motion.div className="absolute inset-y-0 left-0 rounded-full bg-fill-2" animate={{ width: `${(limit / scale) * 100}%` }} transition={spring} />
              <motion.div className={`absolute inset-y-0 left-0 rounded-full ${debt > line ? "bg-bad" : debt > limit ? "bg-weak" : "bg-brand"}`} animate={{ width: `${(debt / scale) * 100}%` }} transition={spring} />
              <motion.div className="absolute inset-y-0 w-[2px] bg-white" animate={{ left: `${(line / scale) * 100}%` }} transition={spring} />
            </div>
            {debt > 1e-7 && line > 0 && (
              <p className={`mt-2.5 text-[14px] ${debt >= line ? "text-bad" : "text-fg-2"}`}>
                {debt >= line
                  ? "Anyone can repay part of this loan and take collateral at a discount. Repay or add collateral."
                  : `Safe unless the collateral loses ${Math.max(0, (1 - debt / line) * 100).toFixed(0)}% of its value, or its grade is cut.`}
              </p>
            )}
          </div>

          <div className="mt-6 flex justify-center">
            <Segmented
              id="desk"
              value={tab}
              onChange={pick}
              options={[
                { value: "collateral", label: "Collateral" },
                { value: "borrow", label: "Borrow" },
                { value: "repay", label: "Repay" },
              ]}
            />
          </div>

          {tab === "collateral" && (
            <div className="mt-5">
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Collateral asset">
                {symbols.map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={sym === s}
                    onClick={() => {
                      setSym(s);
                      setAmount("");
                    }}
                    className={`flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3.5 text-[15px] font-semibold transition-colors ${sym === s ? "bg-white text-black" : "bg-fill text-fg-2 hover:bg-fill-2"}`}
                  >
                    <TokenIcon symbol={s} size={24} />t{s}
                    {info[s] && <span className={`text-[13px] font-normal ${sym === s ? "text-black/60" : "text-fg-3"}`}>{info[s].grade}</span>}
                  </button>
                ))}
              </div>
              <p className="mt-4 text-[14px] text-fg-2">
                Posted {money(posted(sym))} t{sym}. In your account {money(held)}.
                {a && ` Each t${sym} adds ${a.price * a.ltv < 0.1 ? (a.price * a.ltv).toFixed(4) : money(a.price * a.ltv)} USDC of limit.`}
              </p>
              {held <= 1e-7 && posted(sym) <= 1e-7 ? (
                <button type="button" disabled={busy} onClick={fund} className="btn btn-primary mt-4 w-full">
                  Get test funds
                </button>
              ) : (
                <>
                  <Amount value={amount} onChange={setAmount} unit={`t${sym}`} />
                  <Preview show={n > 0}>
                    Adding it lifts the limit to about {money(limit + n * power)} USDC.
                  </Preview>
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={busy || !units || n > held + 1e-7}
                      onClick={() => act(`Posted ${money(n)} t${sym}`, () => w.call(desk, "post", { from: me, asset: token, amount: units! }))}
                      className="btn btn-primary"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      disabled={busy || !units || n > posted(sym) + 1e-7}
                      onClick={() => act(`Took back ${money(n)} t${sym}`, () => w.call(desk, "unpost", { from: me, asset: token, amount: units! }))}
                      className="btn btn-secondary"
                    >
                      Take back
                    </button>
                  </div>
                  <div className="mt-3 flex justify-between text-[13px] text-fg-3">
                    <button type="button" className="hover:text-fg" onClick={() => setAmount(field(held))}>
                      Add all {money(held)}
                    </button>
                    <button type="button" className="hover:text-fg" onClick={() => setAmount(field(free))}>
                      Free to take back {money(free)}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === "borrow" && (
            <div className="mt-5">
              <p className="text-[14px] text-fg-2">
                {anyPosted ? `You can borrow ${money(room)} USDC more${rate ? `, at ${rate} a year` : ""}.` : "Post collateral first. The limit opens as soon as it lands."}
              </p>
              <Amount value={amount} onChange={setAmount} unit="USDC" onMax={() => setAmount(field(room * 0.999))} />
              <Preview show={n > 0}>
                {debt + n > limit + 1e-7
                  ? `That is over the limit by ${money(debt + n - limit)} USDC.`
                  : `Loan after: ${money(debt + n)} of ${money(limit)} USDC${rateBps !== null ? `, about ${money(((debt + n) * rateBps) / 10_000)} USDC of interest a year` : ""}.`}
              </Preview>
              <button
                type="button"
                disabled={busy || !units || n <= 0 || debt + n > limit + 1e-7}
                onClick={() => act(`Borrowed ${money(n)} USDC`, () => w.call(desk, "borrow", { from: me, amount: units! }))}
                className="btn btn-primary mt-4 w-full"
              >
                Borrow USDC
              </button>
            </div>
          )}

          {tab === "repay" && (
            <div className="mt-5">
              <p className="text-[14px] text-fg-2">
                {debt > 1e-7 ? `You owe ${money(debt)} USDC and hold ${money(cash)}.` : "Nothing is owed."}
              </p>
              <Amount value={amount} onChange={setAmount} unit="USDC" onMax={() => setAmount(field(Math.min(debt * 1.0001, cash)))} />
              <Preview show={n > 0}>{n >= debt ? "That clears the loan. Any excess stays in your account." : `Loan after: ${money(debt - n)} USDC.`}</Preview>
              {debt > cash + 1e-7 && (
                <p className="mt-3 text-[13px] text-fg-3">
                  Interest means the loan can outgrow what you borrowed.{" "}
                  <button type="button" className="underline hover:text-fg" disabled={busy} onClick={fund}>
                    Get test USDC
                  </button>{" "}
                  to clear it.
                </p>
              )}
              <button
                type="button"
                disabled={busy || !units || n <= 0 || debt <= 1e-7 || n > cash + 1e-7}
                onClick={() => act(`Repaid ${money(Math.min(n, debt))} USDC`, () => w.call(desk, "repay", { from: me, on_behalf: me, amount: units! }))}
                className="btn btn-primary mt-4 w-full"
              >
                Repay
              </button>
            </div>
          )}
        </>
      )}

      <AnimatePresence mode="wait">
        {status.kind !== "idle" && (
          <motion.div
            key={status.kind}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={spring}
            role="status"
            className={`mt-5 rounded-lg px-4 py-3 text-[15px] ${status.kind === "error" ? "bg-bad-tint text-bad" : status.kind === "done" ? "bg-good-tint text-good" : "bg-fill text-fg-2"}`}
          >
            {status.kind === "working" && (status.note ?? waitText(w.session?.kind))}
            {status.kind === "done" && (
              <>
                {status.label}.{" "}
                {status.hash && (
                  <ExtLink className="underline" href={txUrl(status.hash)}>
                    View transaction
                  </ExtLink>
                )}
              </>
            )}
            {status.kind === "error" && status.message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Amount({ value, onChange, unit, onMax }: { value: string; onChange: (v: string) => void; unit: string; onMax?: () => void }) {
  return (
    <label className="well mt-4 flex items-center gap-3 px-5">
      <span className="sr-only">Amount in {unit}</span>
      <input
        inputMode="decimal"
        placeholder="0.00"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""))}
        className="num h-16 w-full min-w-0 bg-transparent text-[28px] font-bold tracking-[-0.03em] text-fg outline-none placeholder:text-fg-3"
      />
      <span className="shrink-0 text-[15px] text-fg-2">{unit}</span>
      {onMax && (
        <button type="button" className="chip shrink-0 hover:text-fg" onClick={onMax}>
          Max
        </button>
      )}
    </label>
  );
}

function Preview({ show, children }: { show: boolean; children: React.ReactNode }) {
  if (!show) return null;
  return (
    <p className="num mt-3 text-[14px] text-fg-2" aria-live="polite">
      {children}
    </p>
  );
}
