import { Code, H2, Mono, P, Table, Title } from "@/components/docs/parts";
import { ExtLink } from "@/components/ext-link";
import { GRADES } from "@/lib/rater/types";
import { TESTNET, contractUrl } from "@/lib/testnet";

export const metadata = { title: "Ratings contract", description: "Read a Mercury grade from any Soroban contract, and how cuts and raises take effect.", alternates: { canonical: "/docs/contract" } };

const REPO = "https://github.com/Imdavid21/Mercury";

export default function Contract() {
  const id = TESTNET.contracts["Mercury Ratings"];
  const delay = Math.round((TESTNET.params?.upgradeDelay ?? 3_600) / 60);
  return (
    <>
      <Title lead="The latest grade for every market, stored on Stellar testnet. Any Soroban contract can read it with one call and refuse to act below a floor.">Ratings contract</Title>
      {id && (
        <p className="card mt-8 break-all px-6 py-4 text-[14px]">
          <ExtLink href={contractUrl(id)} className="font-mono underline decoration-line-2 hover:text-brand">
            {id}
          </ExtLink>
        </p>
      )}

      <H2 id="read">Read a grade</H2>
      <P>A market is a pool and the asset lent in it. Pass the oldest rating you will accept, in seconds.</P>
      <Code label="Rust example">{`#[contracttype]
pub struct MarketKey {
    pub pool: Address,
    pub asset: Address,
}

#[contractclient(name = "RatingsClient")]
pub trait Ratings {
    fn grade_of(env: Env, market: MarketKey, max_age: u64) -> Option<u32>;
}

match RatingsClient::new(&env, &ratings).grade_of(&market, &86_400) {
    Some(grade) if grade >= 4 => { /* BBB or better: lend */ }
    _ => return Err(Error::BelowFloor),
}`}</Code>
      <P>
        Treat <Mono>None</Mono> as a refusal. It means the market is unrated, its rating is too old, or its first grade is still waiting. The{" "}
        <ExtLink href={`${REPO}/tree/main/examples/grade_gate`} className="text-fg underline decoration-line-2 hover:text-brand">
          grade_gate example
        </ExtLink>{" "}
        is this integration as a full contract, with tests.
      </P>

      <H2 id="grades">Grades as numbers</H2>
      <div className="card mt-5 grid grid-cols-4 sm:grid-cols-8">
        {GRADES.map((g, i) => (
          <div key={g} className="px-4 py-4 text-center">
            <div className="figure text-[22px]">{i}</div>
            <div className="mt-1.5 text-[14px] text-fg-2">{g}</div>
          </div>
        ))}
      </div>

      <H2 id="timing">Cuts and raises</H2>
      <P>
        A cut takes effect in the ledger it is published. A raise, or a first grade, waits {delay} minutes. Until then <Mono>grade_of</Mono> returns the earlier
        grade. Publishing the same raise again does not restart the clock. A stolen rater key can still cut a grade at once, which stops lending, but it cannot
        pull funds toward a market on the spot.
      </P>

      <H2 id="functions">Functions</H2>
      <Table
        label="Contract functions"
        head={["Function", "Who", "What it does"]}
        rows={[
          [<Mono key="1">grade_of(market, max_age)</Mono>, "Anyone", "The grade in force, or None."],
          [<Mono key="2">get(market)</Mono>, "Anyone", "The full record: grade, score, methodology version, inputs hash, time, and any raise still waiting."],
          [<Mono key="3">markets()</Mono>, "Anyone", "Every market ever rated."],
          [<Mono key="4">latest()</Mono>, "Anyone", "When a grade was last published."],
          [<Mono key="5">upgrade_delay()</Mono>, "Anyone", "How long a raise waits, in seconds."],
          [<Mono key="6">publish, publish_batch</Mono>, "Rater", "Publish one grade or many. Each emits an event."],
          [<Mono key="7">set_rater, set_admin, set_upgrade_delay</Mono>, "Admin", "Change roles or the delay."],
        ]}
      />
    </>
  );
}
