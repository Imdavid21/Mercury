import { H2, P, Table, Title } from "@/components/docs/parts";
import { ExtLink } from "@/components/ext-link";
import { LTV_BPS } from "@/lib/assets/score";
import { TIERS } from "@/lib/allocate";
import { displayName } from "@/lib/board";
import { view } from "@/lib/chain/soroban";
import { fmtAgo, shortId } from "@/lib/format";
import { getHistory } from "@/lib/history";
import { getSnapshot, getTestnetSnapshot } from "@/lib/rater/blend";
import { GRADES } from "@/lib/rater/types";
import { soft } from "@/lib/soft";
import { TESTNET, contractUrl, deskAssets, deskId, txUrl } from "@/lib/testnet";

export const revalidate = 60;
export const metadata = { title: "Earn and Borrow", description: "What Mercury's vaults and loans enforce, and what the keeper has done.", alternates: { canonical: "/docs/earn-and-borrow" } };

const HIDDEN = /adapter|mock|Test |BLND|Backstop|Comet|Emitter|Pool Factory|Blend/i;
const pct = (bps: number | undefined) => `${((bps ?? 0) / 100).toFixed(0)}%`;

export default async function EarnAndBorrow() {
  const desk = deskId();
  const source = TESTNET.keeper ?? TESTNET.accounts?.deployer ?? "";
  const [history, main, test, cfg] = await Promise.all([
    getHistory(),
    getSnapshot().catch(soft("mainnet snapshot")),
    getTestnetSnapshot().catch(soft("testnet snapshot")),
    desk && source
      ? view<{ liq_buffer_bps: number; liq_bonus_bps: number; max_rating_age: bigint | number; ltv_bps: number[] }>(desk, "config", [], source).catch(soft("desk config"))
      : null,
  ]);
  const ltv = cfg ? cfg.ltv_bps.map(Number) : LTV_BPS;
  const buffer = cfg ? Number(cfg.liq_buffer_bps) : 500;
  const bonus = cfg ? Number(cfg.liq_bonus_bps) : 300;
  const age = cfg ? Math.round(Number(cfg.max_rating_age) / 86_400) : 30;
  const names = new Map<string, string>([...(main?.markets ?? []), ...(test?.markets ?? [])].map((m) => [m.id, displayName(m.inputs.poolName)]));
  // The borrowing contract rates each collateral token under its own address.
  if (desk) for (const [symbol, token] of Object.entries(deskAssets())) names.set(`${desk}:${token}`, `t${symbol} collateral`);

  return (
    <>
      <Title lead="Both products run on testnet with test tokens. The contracts enforce every rule on this page, whatever the website shows.">Earn and Borrow</Title>

      <H2 id="vaults">Vaults</H2>
      <P>
        The keeper proposes where funds go. The vault checks each market&apos;s grade in the ratings contract before it sends a single unit, and refuses a market
        below its floor or with a grade more than a day old.
      </P>
      <Table label="Vault limits" head={["Vault", "Floor", "Most in one market", "Kept liquid"]} rows={TIERS.map((t) => [t.name, t.floor, `${t.maxMarketBps / 100}%`, `${t.bufferBps / 100}%`])} />
      <P>
        When a market falls below the floor or its grade goes stale, anyone can call <code className="font-mono text-[13px] text-fg">exit_market</code> and the vault pulls everything back. A
        rebalance that loses more than 0.1% of the vault&apos;s value is rejected whole.
      </P>

      <H2 id="loans">Loans</H2>
      <P>The desk reads the grade of the collateral on every action. A grade older than {age} days lends nothing.</P>
      <Table label="Loan limits" head={["Grade", "Borrow up to", "Liquidation line"]} rows={[7, 6, 5, 4].map((g) => [GRADES[g], `${pct(ltv[g])} of value`, `${pct((ltv[g] ?? 0) + buffer)} of value`])} />
      <P>
        Past the line, anyone can repay up to half the loan and take collateral worth {pct(bonus)} more than they paid. Repaying more than you owe is safe: the
        contract takes the debt and no more.
      </P>
      <P>
        Collateral is valued by Price Guard, which takes the median of its feeds and refuses to answer when one is stale or they sit more than 1% apart. No price
        means no new borrowing.
      </P>

      <H2 id="keeper">Keeper activity</H2>
      <P>{history.latest ? `Last round ${fmtAgo(history.latest)}.` : "No round published yet."} One is due every 30 minutes.</P>
      {history.actions.length > 0 && (
        <Table
          label="Latest grade changes"
          head={["Market", "Change", "When", "Proof"]}
          rows={history.actions.slice(0, 8).map((a) => [
            names.get(a.key) ?? names.get(a.pool) ?? shortId(a.pool),
            a.kind === "assigned" ? `Rated ${a.to}` : `${a.kind === "upgrade" ? "Upgraded" : "Downgraded"} to ${a.to}`,
            fmtAgo(a.at),
            <ExtLink key="t" href={txUrl(a.tx)} className="underline decoration-line-2 hover:text-fg">
              Transaction
            </ExtLink>,
          ])}
        />
      )}

      <H2 id="contracts">Contracts</H2>
      <Table
        label="Contract addresses"
        head={["Contract", "Address"]}
        rows={Object.entries(TESTNET.contracts)
          .filter(([name]) => !HIDDEN.test(name))
          .map(([name, id]) => [
            name,
            <ExtLink key="c" href={contractUrl(id)} className="num underline decoration-line-2 hover:text-fg">
              {shortId(id)}
            </ExtLink>,
          ])}
      />
    </>
  );
}
