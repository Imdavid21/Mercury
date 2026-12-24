import { Code, H2, Mono, P, Table, Title } from "@/components/docs/parts";
import { ExtLink } from "@/components/ext-link";

export const metadata = { title: "Source", description: "Run Mercury, check it against the chain, and find your way around the code.", alternates: { canonical: "/docs/source" } };

const REPO = "https://github.com/Imdavid21/Mercury";
const file = (path: string) => (
  <ExtLink key={path} href={`${REPO}/tree/main/${path}`} className="underline decoration-line-2 hover:text-brand">
    <Mono>{path}</Mono>
  </ExtLink>
);

export default function Source() {
  return (
    <>
      <Title
        lead={
          <>
            All of it is open under the MIT licence, at{" "}
            <ExtLink href={REPO} className="text-fg underline decoration-line-2 hover:text-brand">
              github.com/Imdavid21/Mercury
            </ExtLink>
            .
          </>
        }
      >
        Source
      </Title>

      <H2 id="run">Run it</H2>
      <P>You need Node 22 and pnpm 10. No keys and no environment variables.</P>
      <Code label="Commands to run Mercury">{`git clone https://github.com/Imdavid21/Mercury
cd Mercury
pnpm demo     # the app at http://localhost:3000
pnpm judge    # checks the claims against the chain`}</Code>

      <H2 id="check">What pnpm judge checks</H2>
      <P>
        It recomputes every grade from stored mainnet inputs, compares each deployed contract&apos;s code hash with the recorded one, confirms the recorded
        transactions, and reads the vault floors, loan limits and prices from testnet. It exits with an error if the chain disagrees.
      </P>

      <H2 id="map">Where things are</H2>
      <Table
        label="Code map"
        head={["Path", "What is there"]}
        rows={[
          [file("apps/web/lib/rater/score.ts"), "The methodology, as pure functions with no network access."],
          [file("apps/web/lib/rater/read.ts"), "Reads pools, reserves and backstops from Stellar."],
          [file("apps/web/lib/rater/oracles.ts"), "Works out where prices come from and who controls a pool."],
          [file("apps/web/lib/routes.ts"), "Finds which markets take a deposit now, by simulating one."],
          [file("apps/web/lib/execute.ts"), "Builds mainnet deposits and withdrawals and forwards what the wallet signs."],
          [file("apps/web/lib/keeper/round.ts"), "One keeper round: publish grades, move vault funds."],
          [file("contracts"), "The Soroban contracts and their tests."],
          [file("examples/grade_gate"), "A small contract that reads a grade."],
        ]}
      />

      <H2 id="tests">Tests</H2>
      <Code label="Test commands">{`pnpm --filter web test
cd contracts && cargo test
pnpm --filter web exec playwright test`}</Code>
      <P>
        The browser tests open a demo account and a passkey account on testnet, and each one borrows, repays, deposits and withdraws. They also request a quote
        for every live mainnet route.
      </P>
    </>
  );
}
