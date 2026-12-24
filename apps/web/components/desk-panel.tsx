"use client";

import { fromUnits7 as num, money } from "@/lib/format";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { motion } from "motion/react";
import { useCallback, useState, useSyncExternalStore } from "react";
import { GRADES } from "@/lib/rater/types";
import { deskError } from "@/lib/errors";
import { deskAssets, deskId, txUrl, usdcId } from "@/lib/testnet";
import { StatusView, type Move, type Stage, type Status } from "./progress";
import { TokenIcon } from "./token-icon";
import { Segmented, spring } from "./ui";
import { StartButtons } from "./wallet/sign-in";
import { useWallet } from "./wallet/wallet";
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
type Tab = "collateral" | "borrow" | "repay";

export interface DeskAsset {
  grade: string;
  ltv: number;
  /** Price in USDC, from the price guard the desk uses. */
  price: number;
}

export interface DeskRules {
  /** Loan-to-value in basis points for each grade, D to AAA. */
  ltvBps: number[];
  liqBufferBps: number;
}

const moves = {
  lock: (token: string): Move => ({ token, out: true, place: "lock", name: "Collateral" }),
  unlock: (token: string): Move => ({ token, out: false, place: "lock", name: "Collateral" }),
  borrow: { token: "USDC", out: false, place: "tank", name: "Lenders" } as Move,
  repay: { token: "USDC", out: true, place: "tank", name: "Lenders" } as Move,
};

const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const noSubscribe = () => () => undefined;

/**
 * The borrower's whole loan in one panel. Three tabs, each with one amount and its effect shown before signing.
 * The tab that opens is the next sensible step, but every action stays one click away.
 */
export function DeskPanel({ assets: info, rateBps, rules }: { assets: Record<string, DeskAsset>; rateBps: number | null; rules: DeskRules }) {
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
  const [move, setMove] = useState<Move | null>(null);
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
    return <div className="card p-6 text-fg-2">Borrowing opens here when the desk is live.</div>;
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
  const noTokens = symbols.every((s) => (bal?.tokens[s] ?? 0) <= 1e-7 && posted(s) <= 1e-7);
  const busy = status.kind === "working" || status.kind === "funding";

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

  const act = async (label: string, m: Move | null, fn: () => Promise<string>) => {
    setMove(m);
    setStatus({ kind: "working", stage: "check" });
    try {
      const hash = await fn();
      setStatus({ kind: "done", label, hash });
      setAmount("");
      setTab(null);
      await refresh();
    } catch (e) {
      setStatus({ kind: "error", message: deskError(e) });
      // Some steps may have landed before one failed, so show what is really there.
      await refresh();
    }
  };
  const stage = (x: Stage) => setStatus({ kind: "working", stage: x });
  const fund = () => act("Test funds added", null, () => w.fund((landed) => setStatus({ kind: "funding", landed })));

  /** Clear the loan if there is one, then take every posted token back. One call each, in order. */
  const leave = () =>
    act(debt > 1e-7 ? "Loan closed, all collateral back" : "Took back all collateral", debt > 1e-7 ? moves.repay : moves.unlock(symbols.find((s) => posted(s) > 0) ?? sym), async () => {
      let hash = "";
      // Read it again rather than trust what is on screen, which can be a step behind.
      const now = () => w.read<Pos>(desk, "position", { who: me });
      let p = await now();
      if (p.debt > 0n) {
        // A little over the debt covers interest that builds up on the way. The contract takes only what is owed.
        const pay = toUnits(field(Math.min(num(p.debt) * 1.0001 + 1e-6, cash)));
        if (pay) hash = await w.call(desk, "repay", { from: me, on_behalf: me, amount: pay }, stage);
        // Some public nodes answer from a ledger ago. Collateral only leaves once the loan reads as cleared.
        for (let i = 0; i < 12 && (p = await now()).debt > 0n; i++) await pause(1_500);
      }
      for (const c of p.collateral.filter((x) => x.amount > 0n)) {
        setMove(moves.unlock(symbols.find((s) => assets[s] === c.asset) ?? sym));
        const take = () => w.call(desk, "unpost", { from: me, asset: c.asset, amount: c.amount }, stage);
        // Refused as if the loan were still open: the node asked was behind, so ask again before giving up.
        hash = await take().catch(async (e) => {
          if (p.debt > 0n || !/#3\b|#4\b/.test(String((e as Error)?.message ?? e))) throw e;
          await pause(6_000);
          return take();
        });
      }
      return hash;
    });

  const state = debt <= 1e-7 ? (anyPosted ? "ready" : "empty") : debt >= line && line > 0 ? "liquidatable" : debt > limit ? "over" : "safe";
  const STATE: Record<typeof state, { text: string; tone: string }> = {
    empty: { text: "No loan", tone: "text-fg-2" },
    ready: { text: "Ready to borrow", tone: "text-brand" },
    safe: { text: "Safe", tone: "text-brand" },
    over: { text: "Over the limit", tone: "text-weak" },
    liquidatable: { text: "Can be liquidated", tone: "text-bad" },
  };
  // What a cut would do, if every posted asset fell to that grade.
  const value = (pos?.collateral ?? []).reduce((t, c) => t + num(c.value), 0);
  const top = Math.max(0, ...(pos?.collateral ?? []).filter((c) => c.amount > 0n).map((c) => rules.ltvBps.indexOf(c.ltv_bps)));
  const cuts = [6, 5, 4, 3]
    .filter((g) => g < top)
    .map((g) => {
      const ltv = (rules.ltvBps[g] ?? 0) / 10_000;
      const lim = value * ltv;
      const edge = ltv > 0 ? value * (ltv + rules.liqBufferBps / 10_000) : 0;
      const word = debt <= lim ? "Safe" : debt <= edge ? "Over the limit" : "Liquidatable";
      return { grade: GRADES[g], limit: lim, word, tone: word === "Safe" ? "text-good" : word === "Liquidatable" ? "text-bad" : "text-weak" };
    });
  const scale = Math.max(line, debt, limit, 1) * 1.1;

  return (
    <div className="card p-5 sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[22px] font-bold tracking-[-0.03em]">Your loan</h2>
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
        <div className="mt-1">
          <StartButtons />
        </div>
      ) : (
        <>
          {/* With nothing posted there is no limit to draw, so the panel goes straight to the first step. */}
          {state !== "empty" && (
          <div className="mt-5 sm:mt-6">
            <div className="flex items-end justify-between gap-3 text-[14px] text-fg-2">
              <span>
                Borrowed
                <b className="figure mt-1 block text-[24px] leading-none text-fg">{money(debt)}</b>
              </span>
              <span className="num text-right">Limit {money(limit)} USDC</span>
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
                  : `Can be liquidated above ${money(line)}. Safe unless the collateral loses ${Math.max(0, (1 - debt / line) * 100).toFixed(0)}% of its value, or its grade is cut.`}
              </p>
            )}
          </div>
          )}

          <div className="mt-5 flex sm:mt-6 sm:justify-center [&>*]:max-sm:w-full [&_button]:max-sm:flex-1">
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
              <p className="text-[14px] text-fg-2">
                {noTokens ? "You need collateral first. " : `Posted ${money(posted(sym))}. In your account ${money(held)}. `}
                {a && `Each ${sym} lets you borrow ${a.price * a.ltv < 0.1 ? (a.price * a.ltv).toFixed(4) : money(a.price * a.ltv)} USDC.`}
              </p>
              {noTokens ? (
                <button type="button" disabled={busy} onClick={fund} className="btn btn-primary mt-4 w-full">
                  Get test funds
                </button>
              ) : (
                <>
                  <Amount
                    value={amount}
                    onChange={setAmount}
                    unit={sym}
                    picker={
                      <AssetMenu
                        value={sym}
                        options={symbols.map((s) => ({ symbol: s, grade: info[s]?.grade ?? "", held: bal?.tokens[s] ?? 0 }))}
                        onPick={(s) => {
                          setSym(s);
                          setAmount("");
                        }}
                      />
                    }
                  />
                  <Preview show={n > 0}>
                    Adding it lifts the limit to about {money(limit + n * power)} USDC.
                  </Preview>
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={busy || !units || n > held + 1e-7}
                      onClick={() => act(`Posted ${money(n)} ${sym}`, moves.lock(sym), () => w.call(desk, "post", { from: me, asset: token, amount: units! }, stage))}
                      className="btn btn-primary"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      disabled={busy || !units || n > posted(sym) + 1e-7}
                      onClick={() => act(`Took back ${money(n)} ${sym}`, moves.unlock(sym), () => w.call(desk, "unpost", { from: me, asset: token, amount: units! }, stage))}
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
                onClick={() => act(`Borrowed ${money(n)} USDC`, moves.borrow, () => w.call(desk, "borrow", { from: me, amount: units! }, stage))}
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
                onClick={() => act(`Repaid ${money(Math.min(n, debt))} USDC`, moves.repay, () => w.call(desk, "repay", { from: me, on_behalf: me, amount: units! }, stage))}
                className="btn btn-primary mt-4 w-full"
              >
                Repay
              </button>
            </div>
          )}
          {anyPosted && (
            <button type="button" disabled={busy || (debt > 1e-7 && debt > cash)} onClick={leave} className="btn btn-secondary mt-3 w-full">
              {debt > 1e-7 ? "Repay and take back all collateral" : "Take back all collateral"}
            </button>
          )}
        </>
      )}

      <StatusView status={status} move={move} symbols={["USDC", ...symbols]} href={txUrl} />

      {w.session && debt > 1e-7 && (
        <details className="group mt-6 border-t border-line pt-4">
          <summary className="flex cursor-pointer list-none items-center justify-between text-[14px] text-fg-2 hover:text-fg [&::-webkit-details-marker]:hidden">
            If the grade is cut
            <svg viewBox="0 0 16 16" className="size-4 transition-transform group-open:rotate-180" aria-hidden>
              <path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </summary>
          <ul className="mt-3 divide-y divide-line text-[14px]" aria-label="This loan at lower grades">
            {cuts.map((c) => (
              <li key={c.grade} className="flex items-center justify-between py-2.5">
                <span className="font-semibold">{c.grade}</span>
                <span className="num text-fg-2">Limit {money(c.limit)}</span>
                <span className={`w-28 text-right font-semibold ${c.tone}`}>{c.word}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** The asset, chosen where its amount is typed. */
function AssetMenu({ value, options, onPick }: { value: string; options: { symbol: string; grade: string; held: number }[]; onPick: (s: string) => void }) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>
        <button type="button" aria-label={`Collateral: ${value}. Change`} className="-mr-2 flex shrink-0 items-center gap-2 rounded-full bg-fill py-1.5 pl-1.5 pr-3 text-[15px] font-semibold hover:bg-fill-2">
          <TokenIcon symbol={value} size={24} />
          {value}
          <svg viewBox="0 0 16 16" className="size-3.5 text-fg-2" aria-hidden>
            <path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={14} className="z-50 w-[300px] max-w-[88vw] rounded-xl bg-surface p-2 shadow-float">
          <Menu.RadioGroup value={value} onValueChange={onPick}>
            {options.map((o) => (
              <Menu.RadioItem key={o.symbol} value={o.symbol} className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 outline-none data-[highlighted]:bg-fill data-[state=checked]:bg-fill">
                <TokenIcon symbol={o.symbol} size={30} />
                <span className="font-semibold">{o.symbol}</span>
                <span className="text-[13px] text-fg-3">{o.grade}</span>
                <span className="num ml-auto text-[14px] text-fg-2">{money(o.held)}</span>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

function Amount({ value, onChange, unit, onMax, picker }: { value: string; onChange: (v: string) => void; unit: string; onMax?: () => void; picker?: React.ReactNode }) {
  return (
    <div className="well mt-4 flex items-center gap-3 px-5">
      <input
        aria-label={`Amount in ${unit}`}
        inputMode="decimal"
        placeholder="0.00"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""))}
        className="num h-16 w-full min-w-0 bg-transparent text-[28px] font-bold tracking-[-0.03em] text-fg outline-none placeholder:text-fg-3"
      />
      {picker ?? <span className="shrink-0 text-[15px] text-fg-2">{unit}</span>}
      {onMax && (
        <button type="button" className="chip shrink-0 hover:text-fg" onClick={onMax}>
          Max
        </button>
      )}
    </div>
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
