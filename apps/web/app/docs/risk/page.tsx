import Link from "next/link";
import { ExtLink } from "@/components/ext-link";
import { SDF_STANDARDS_URL } from "@/lib/rater/score";
import { shortId } from "@/lib/format";
import { TESTNET, contractUrl } from "@/lib/testnet";

export const metadata = {
  title: "Risk",
  description: "Mercury's own risk page: audit status, known limits, every privileged role, outside dependencies, backstops and incidents.",
  alternates: { canonical: "/docs/risk" },
};

const REPO = "https://github.com/Imdavid21/Mercury";
const account = (id: string) => `https://stellar.expert/explorer/testnet/account/${id}`;

const ROLES: { contract: string; role: string; can: string; delay: string }[] = [
  { contract: "Mercury Ratings", role: "Rater", can: "Publish a grade for any market.", delay: "A cut is instant. A raise or a first grade waits the raise delay." },
  { contract: "Mercury Ratings", role: "Admin", can: "Replace the rater, replace the admin, change the raise delay.", delay: "None" },
  { contract: "Vaults", role: "Keeper", can: "Move funds between registered markets, within the floor, caps and buffer the contract enforces.", delay: "None" },
  { contract: "Vaults", role: "Admin", can: "Register a market and its adapter, change the floor and caps, pause deposits, replace the keeper and the admin.", delay: "None" },
  { contract: "Collateral desk", role: "Admin", can: "Add a collateral asset, change the rate, the loan-to-value table and the liquidation settings, replace the admin.", delay: "None" },
  { contract: "Price Guard", role: "Admin", can: "Choose the feeds behind each price and the spread and age it tolerates.", delay: "None" },
  { contract: "Test tokens and feeds", role: "Admin", can: "Mint test tokens and set test prices.", delay: "None" },
];

const LIMITS: string[] = [
  "Mercury reports each market's quantum exposure. Its own keeper and admin keys are Ed25519 today, so they are exposed in the same way.",
  "Mercury's contracts are on testnet only. Vault deposits, loans and collateral there are test tokens with no value.",
  "Supplying from Markets is different: it moves real USDC on mainnet, from your wallet into another protocol's pool. Mercury simulates the call and forwards what you sign. It holds nothing, and it cannot recover a loss in that pool.",
  "One key holds every role above. Changes to vault and desk settings take effect at once, with no timelock. A production deployment needs a multisig admin and a delay on settings, which the contracts do not have today.",
  "The rater is one off-chain program. Nobody can dispute a grade onchain. The inputs and their hash are public, so a wrong grade can be shown to be wrong, but not overturned.",
  "Test prices are pinned. The price guard's median, spread and staleness checks run on every read, but the two feeds behind them are mock contracts, not Reflector.",
  "A passkey account asks once and then not again for an hour. In that hour a temporary key in this browser signs. The Session Guard contract lets it use Mercury's contracts and their test tokens only, and refuses any call that names another address. Somebody who stole the key could still move your money in and out of Mercury, borrow against it, or lock tokens in those contracts. The account menu ends a session, or asks you every time. Other wallets always ask, because they hold the only key.",
  "Passkey accounts pay their own fees from a key kept in the browser, funded by the testnet faucet. That is a testnet convenience, not a design for mainnet.",
  "The desk has one interest rate and no reserve. A loan that goes underwater before it is liquidated is a loss for the desk's lenders.",
  "When the price guard refuses a price, that collateral counts as zero. Nothing can be borrowed against it and it cannot be seized, but a loan that also holds other collateral is measured without it.",
];

const DEPENDS: { name: string; fails: string }[] = [
  { name: "Blend pool, testnet", fails: "The vaults lend into one Blend pool deployed by this repository's script. If it freezes, vault withdrawals are limited to idle funds until it reopens." },
  { name: "Stellar RPC and Horizon", fails: "Mainnet reads rotate across public endpoints. If none answers, pages show the last read stored with the code and say so, and the keeper publishes nothing." },
  { name: "The pools on the board", fails: "A deposit into a mainnet pool carries that pool's risk in full: its code, its oracle, its admin and its borrowers. The market report lists what Mercury could read about each." },
  { name: "Reflector and other oracles", fails: "Mercury reads how each mainnet pool uses them. It does not depend on them for its own testnet prices." },
  { name: "The keeper's host", fails: "Rounds run from the site's scheduler and from a GitHub workflow. If both stop, grades age: vaults stop lending after a day, and anyone can pull vault funds out of a market whose grade has gone stale." },
];

export default function Risk() {
  const keeper = TESTNET.keeper;
  const delay = TESTNET.params?.upgradeDelay ?? 3_600;
  const vaultAge = TESTNET.params?.vaultMaxRatingAge ?? 86_400;
  const deskAge = TESTNET.params?.deskMaxRatingAge ?? 30 * 86_400;
  const named = ["Mercury Ratings", "Prime vault", "Core vault", "Yield vault", "Collateral desk", "Price Guard"].filter((n) => TESTNET.contracts[n]);
  return (
    <div>
      <h1 className="display text-[44px] sm:text-[60px]">Risk</h1>
      <p className="mt-5 max-w-[42rem] text-[19px] leading-relaxed text-fg-2">
        SDF&apos;s{" "}
        <ExtLink href={SDF_STANDARDS_URL} className="text-fg underline decoration-line-2 hover:text-brand">
          security standards
        </ExtLink>{" "}
        ask every protocol for one public risk page. Mercury reads other protocols against those standards, so this is the same page for Mercury itself.
      </p>

      <div className="mt-10 grid gap-6 md:grid-cols-3">
        <Fact title="Audits" value="None" tone="text-bad" body="The contracts have not been audited. They run on testnet with test tokens and should not hold real funds." />
        <Fact title="First-loss capital" value="None" tone="text-bad" body="There is no backstop and no insurance. On the desk, a bad loan is a loss for its lenders." />
        <Fact title="Incidents" value="None" tone="text-fg" body="No loss of funds. Keeper outages are logged as issues in the repository." />
      </div>

      <h2 className="display mt-16 text-[32px] sm:text-[40px]">Privileged roles</h2>
      <p className="mt-3 max-w-[44rem] leading-relaxed text-fg-2">
        No Mercury contract can be upgraded. A change of code means a new deployment at a new address.
        {keeper && (
          <>
            {" "}
            On testnet every role below is held by one account,{" "}
            <ExtLink href={account(keeper)} className="num text-fg underline decoration-line-2 hover:text-brand">
              {shortId(keeper)}
            </ExtLink>
            , the keeper.
          </>
        )}
      </p>
      <div className="card mt-6 overflow-x-auto">
        <table className="table w-full min-w-[760px] text-[15px]" aria-label="Privileged roles">
          <thead>
            <tr>
              <th className="!pl-6">Contract</th>
              <th>Role</th>
              <th>What it can do</th>
              <th className="!pr-6">Delay</th>
            </tr>
          </thead>
          <tbody>
            {ROLES.map((r) => (
              <tr key={r.contract + r.role}>
                <td className="!pl-6 font-semibold">{r.contract}</td>
                <td>{r.role}</td>
                <td className="leading-relaxed text-fg-2">{r.can}</td>
                <td className="!pr-6 leading-relaxed text-fg-2">{r.delay}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-3">
        <Fact title="Raise delay" value={`${Math.round(delay / 60)} minutes`} tone="text-fg" body="A raised grade does not take effect until this long after it is published. A cut is immediate." />
        <Fact title="Vaults refuse a grade older than" value={`${Math.round(vaultAge / 3_600)} hours`} tone="text-fg" body="Past that, a vault lends nothing new and anyone can pull its funds out of the market." />
        <Fact title="The desk refuses a grade older than" value={`${Math.round(deskAge / 86_400)} days`} tone="text-fg" body="Longer than the vaults, so a loan is not liquidated because a testnet keeper went quiet." />
      </div>

      <h2 className="display mt-16 text-[32px] sm:text-[40px]">Known limits</h2>
      <ul className="card mt-6 divide-y divide-line">
        {LIMITS.map((l) => (
          <li key={l} className="px-6 py-4 leading-relaxed text-fg-2 sm:px-7">
            {l}
          </li>
        ))}
      </ul>

      <h2 className="display mt-16 text-[32px] sm:text-[40px]">What Mercury depends on</h2>
      <dl className="card mt-6 divide-y divide-line">
        {DEPENDS.map((d) => (
          <div key={d.name} className="grid gap-x-8 gap-y-1 px-6 py-4 sm:px-7 md:grid-cols-[220px_minmax(0,1fr)]">
            <dt className="font-semibold">{d.name}</dt>
            <dd className="leading-relaxed text-fg-2">{d.fails}</dd>
          </div>
        ))}
      </dl>

      <h2 className="display mt-16 text-[32px] sm:text-[40px]">Contracts</h2>
      <p className="mt-3 max-w-[44rem] leading-relaxed text-fg-2">
        Stellar testnet. The repository records the SHA-256 of every WASM it deployed, and CI rebuilds the contracts and compares, so the code you read is the code
        that runs.
      </p>
      <dl className="card mt-6 grid gap-x-10 px-6 py-2 sm:px-7 md:grid-cols-2">
        {named.map((n) => (
          <div key={n} className="flex items-center justify-between gap-4 border-b border-line py-3 last:border-b-0 md:[&:nth-last-child(-n+2)]:border-b-0">
            <dt className="text-fg-2">{n}</dt>
            <dd>
              <ExtLink href={contractUrl(TESTNET.contracts[n])} className="num text-[14px] underline decoration-line-2 hover:text-brand">
                {shortId(TESTNET.contracts[n])}
              </ExtLink>
            </dd>
          </div>
        ))}
      </dl>

      <p className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
        <ExtLink href={`${REPO}/blob/main/SECURITY.md`} className="underline decoration-line-2 hover:text-brand">
          Report a vulnerability
        </ExtLink>
        <ExtLink href={`${REPO}/tree/main/contracts`} className="underline decoration-line-2 hover:text-brand">
          Contract source
        </ExtLink>
        <ExtLink href={`${REPO}/blob/main/apps/web/lib/deployments.testnet.json`} className="underline decoration-line-2 hover:text-brand">
          Deployment record
        </ExtLink>
        <Link href="/docs/methodology#limits" className="underline decoration-line-2 hover:text-brand">
          Limits of the ratings
        </Link>
      </p>
    </div>
  );
}

function Fact({ title, value, tone, body }: { title: string; value: string; tone: string; body: string }) {
  return (
    <div className="card p-6 sm:p-7">
      <h2 className="text-[15px] text-fg-2">{title}</h2>
      <p className={`mt-3 text-[28px] font-bold leading-none tracking-[-0.03em] ${tone}`}>{value}</p>
      <p className="mt-4 text-[15px] leading-relaxed text-fg-2">{body}</p>
    </div>
  );
}
