import { ByNetwork } from "@/components/network";
import { toRoute } from "@/lib/board";
import { getLive } from "@/lib/live";
import { soft } from "@/lib/soft";
import { MainnetView } from "./mainnet-view";
import { PortfolioView } from "./portfolio-view";

export const revalidate = 60;
export const metadata = { title: "Portfolio", description: "Your balances, deposits, loans and activity on Mercury.", alternates: { canonical: "/portfolio" } };

export default async function Portfolio() {
  const live = await getLive().catch(soft("live markets"));
  // Pools whose deposits Mercury can read back: open ones, and any Blend pool someone may still hold a deposit in.
  const pools = (live?.snap.markets ?? []).filter((m) => live!.ready(m) || m.inputs.protocol.startsWith("Blend")).map((m) => toRoute(m, live!.ready(m)));
  return <ByNetwork testnet={<PortfolioView />} mainnet={<MainnetView pools={pools} />} />;
}
