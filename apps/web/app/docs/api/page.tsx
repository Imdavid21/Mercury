import Link from "next/link";
import { Code, H2, Mono, P, Table, Title } from "@/components/docs/parts";

export const metadata = { title: "Data API", description: "Mercury's ratings and their inputs as JSON, with badges. No key needed.", alternates: { canonical: "/docs/api" } };

const SITE = "https://mercury-ten-brown.vercel.app";
const POOL = "CBAKAZUEJBAFA2DCGBRS2WKJT3FNIMJBHTFL76AY7XMAVEINQNNIQWAO";

export default function Api() {
  return (
    <>
      <Title lead="Every rating and the inputs behind it, as JSON. There is no key and no sign-up. Responses are cached for five minutes.">Data API</Title>

      <H2 id="endpoints">Endpoints</H2>
      <Table
        label="Endpoints"
        head={["Request", "Returns"]}
        rows={[
          [<Link key="a" href="/api/markets" prefetch={false} className="underline decoration-line-2 hover:text-brand"><Mono>GET /api/markets</Mono></Link>, "Every rated mainnet market, open or not, with its grade, caps and whether it takes deposits now."],
          [<Link key="b" href={`/api/markets/${POOL}`} prefetch={false} className="underline decoration-line-2 hover:text-brand"><Mono>GET /api/markets/:pool</Mono></Link>, "One market in full: all six factors, each reading behind them, the SDF standards check and the raw inputs."],
          [<Link key="c" href="/api/history" prefetch={false} className="underline decoration-line-2 hover:text-brand"><Mono>GET /api/history</Mono></Link>, "Grade changes read back from the ratings contract's events, with transaction hashes."],
          [<Link key="d" href={`/badge/${POOL}`} prefetch={false} className="underline decoration-line-2 hover:text-brand"><Mono>GET /badge/:pool</Mono></Link>, "The current grade as an SVG image for a README or a pool page."],
        ]}
      />

      <H2 id="example">Example</H2>
      <Code label="Request the investment grade markets that take deposits now">{`const res = await fetch("${SITE}/api/markets");
const { markets } = await res.json();

const open = markets.filter(
  (m) => m.acceptsDeposits && ["AAA", "AA", "A", "BBB"].includes(m.grade),
);`}</Code>

      <H2 id="fields">Fields in /api/markets</H2>
      <Table
        label="Fields"
        head={["Field", "Meaning"]}
        rows={[
          [<Mono key="1">methodology</Mono>, "The version that produced these grades."],
          [<Mono key="2">source</Mono>, <>&quot;live&quot;, or &quot;snapshot&quot; when no mainnet endpoint answered and the stored read was used.</>],
          [<Mono key="3">readAt</Mono>, "When mainnet was read, in Unix seconds."],
          [<Mono key="4">routesCheckedAt</Mono>, "When deposits were last simulated. Null if they were not."],
          [<Mono key="5">grade, score</Mono>, "The published grade and its score from 0 to 100, after caps."],
          [<Mono key="6">rawScore</Mono>, "The weighted score before caps."],
          [<Mono key="7">caps</Mono>, "Each cap that applies: the grade it holds the market to, the reason, and what would lift it."],
          [<Mono key="8">status</Mono>, "Active, On ice, Frozen or Setup, from the pool."],
          [<Mono key="9">acceptsDeposits</Mono>, "True when a simulated USDC deposit went through. Null when it was not checked."],
          [<Mono key="10">supplyApy, utilization</Mono>, "Fractions, so 0.067 is 6.7%."],
          [<Mono key="11">inputsHash</Mono>, "SHA-256 of the canonical inputs, the same hash published onchain with the grade."],
        ]}
      />

      <H2 id="verify">Check a grade yourself</H2>
      <P>
        A grade depends only on its inputs. Take <Mono>inputs</Mono> from a market&apos;s response, sort its keys, hash the JSON with SHA-256, and compare with{" "}
        <Mono>inputsHash</Mono> and with the record in the{" "}
        <Link href="/docs/contract" className="text-fg underline decoration-line-2 hover:text-brand">
          ratings contract
        </Link>
        . Then run the scoring code on the same inputs. <Mono>pnpm judge</Mono> in the repository does both for every market.
      </P>
    </>
  );
}
