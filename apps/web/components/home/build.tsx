import Link from "next/link";
import { ExtLink } from "@/components/ext-link";
import { TESTNET, contractUrl } from "@/lib/testnet";

const REPO = "https://github.com/Imdavid21/Mercury";

const RUST = `#[contractclient(name = "RatingsClient")]
pub trait Ratings {
    fn grade_of(env: Env, market: MarketKey, max_age: u64) -> Option<u32>;
}

// 0 is D, 4 is BBB, 7 is AAA. None means unrated, stale, or a raise still waiting.
match RatingsClient::new(&env, &ratings).grade_of(&market, &86_400) {
    Some(grade) if grade >= 4 => { /* lend */ }
    _ => return Err(Error::BelowFloor),
}`;

/** How another contract reads a grade. The snippet is the whole integration; the example contract is tested in CI. */
export function BuildOnIt() {
  const ratings = TESTNET.contracts["Mercury Ratings"];
  return (
    <section className="card grid overflow-hidden lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]" aria-label="Integrate">
      <div className="p-6 sm:p-8">
        <h2 className="display text-[32px] sm:text-[40px]">One call from any contract</h2>
        <p className="mt-4 max-w-[34rem] leading-relaxed text-fg-2">
          A grade is a number in a contract, not a badge on a website. Mercury&apos;s vaults and its borrowing desk read it on every action, and any Soroban
          contract can do the same. A cut applies in the ledger it lands in. A raise waits an hour first, so a wrong key cannot pull funds toward a market.
        </p>
        <p className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[15px]">
          {ratings && (
            <ExtLink href={contractUrl(ratings)} className="underline decoration-line-2 hover:text-brand">
              Ratings contract
            </ExtLink>
          )}
          <ExtLink href={`${REPO}/tree/main/examples/grade_gate`} className="underline decoration-line-2 hover:text-brand">
            Example contract, with tests
          </ExtLink>
          <Link href="/api/markets" prefetch={false} className="underline decoration-line-2 hover:text-brand">
            Ratings as JSON
          </Link>
        </p>
      </div>
      <pre className="overflow-x-auto border-line bg-fill p-6 text-[13px] leading-[1.7] text-fg-2 sm:p-8 max-lg:border-t lg:border-l" tabIndex={0} aria-label="Rust example">
        <code className="font-mono">{RUST}</code>
      </pre>
    </section>
  );
}
