import Link from "next/link";
import { DOCS } from "@/components/docs/pages";
import { H2, P, Table, Title } from "@/components/docs/parts";

export const metadata = { title: "Docs", description: "How Mercury works: the methodology, the data API, the ratings contract, the source and the risks.", alternates: { canonical: "/docs" } };

export default function Docs() {
  return (
    <>
      <Title lead="Today every lending pool shows you what it pays, and how safe it is you have to work out yourself. With a score on each one, you know what you are lending to before you lend. Mercury reads every USDC lending market it can find on Stellar and gives it that score, onchain, where other contracts can use it too.">Docs</Title>

      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {DOCS.slice(1).map((d) => (
          <Link key={d.href} href={d.href} className="card group p-6 transition-colors hover:bg-raised">
            <h2 className="text-[20px] font-bold tracking-[-0.02em] group-hover:text-brand">{d.title}</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-fg-2">{d.what}</p>
          </Link>
        ))}
      </div>

      <H2>How it fits together</H2>
      <P>One read feeds everything. The same grade that appears on a market is the number the vaults and the borrowing desk obey.</P>
      <Table
        label="The parts of Mercury"
        head={["Part", "What it does", "Network"]}
        rows={[
          ["Markets", "Lists the markets that take a USDC deposit right now, proven by simulating one. You can supply or withdraw from your own wallet.", "Mainnet, real USDC"],
          ["Ratings contract", "Holds the latest grade for each market. A cut applies at once. A raise waits an hour.", "Testnet"],
          ["Earn", "Three USDC vaults with a grade floor. The contract refuses to lend below it.", "Testnet, test tokens"],
          ["Borrow", "USDC loans against tokenized funds. The asset's grade sets the limit.", "Testnet, test tokens"],
          ["Keeper", "Publishes grades and moves vault funds, inside limits the contracts enforce.", "Testnet"],
        ]}
      />

      <H2>Accounts</H2>
      <P>
        A passkey makes a smart account that your device unlocks, with no seed phrase. A demo account is a testnet key kept in your browser. Both are for Earn
        and Borrow. Supplying on mainnet needs a Stellar wallet that holds USDC.
      </P>
    </>
  );
}
