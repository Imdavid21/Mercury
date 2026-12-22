import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import Link from "next/link";
import "@fontsource-variable/ibm-plex-sans/wght.css";
import { Mark } from "@/components/mark";
import { SiteHeader } from "@/components/site-header";
import { ErrorReporter } from "@/components/error-reporter";
import { SignInDialog } from "@/components/wallet/sign-in";
import { WalletProvider } from "@/components/wallet/wallet";
import { METHODOLOGY_VERSION } from "@/lib/rater/types";
import { TESTNET, contractUrl } from "@/lib/testnet";
import "./globals.css";
import { ExtLink } from "@/components/ext-link";

export const metadata: Metadata = {
  metadataBase: new URL("https://mercury-ten-brown.vercel.app"),
  title: { default: "Mercury · Credit ratings for Stellar lending", template: "%s · Mercury" },
  description:
    "Independent credit ratings for every USDC lending market on Stellar, published onchain, with vaults and a borrowing desk that act on them.",
};

export const viewport: Viewport = { themeColor: "#f3f5f8" };

const FOOT = [
  { title: "Product", links: [["Markets", "/"], ["Borrow", "/borrow"], ["Earn", "/earn"], ["Account", "/account"]] },
  { title: "Ratings", links: [["Methodology", "/methodology"], ["Market data API", "/api/markets"], ["Keeper status", "/api/keeper"]] },
  {
    title: "Onchain",
    links: [
      ["Ratings contract", TESTNET.contracts["Mercury Ratings"] ? contractUrl(TESTNET.contracts["Mercury Ratings"]) : "https://github.com/Imdavid21/Mercury"],
      ["Borrowing contract", TESTNET.contracts["Collateral desk"] ? contractUrl(TESTNET.contracts["Collateral desk"]) : "https://github.com/Imdavid21/Mercury"],
      ["Source code", "https://github.com/Imdavid21/Mercury"],
    ],
  },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistMono.variable}>
      <body className="flex min-h-dvh flex-col bg-bg font-sans text-fg">
        <ErrorReporter />
        <WalletProvider>
            <SiteHeader />
            <main id="main" tabIndex={-1} className="flex-1 outline-none">
              {children}
            </main>
            <footer className="mt-24 bg-navy pb-24 text-[14px] text-white/70 md:pb-0">
              <div className="mx-auto grid max-w-[1240px] gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_repeat(3,1fr)]">
                <div className="max-w-xs">
                  <div className="flex items-center gap-2.5 text-[17px] font-semibold text-white">
                    <span className="grid h-7 w-7 place-items-center rounded-sm bg-white text-navy">
                      <Mark className="h-[18px] w-[18px]" strokeWidth={2.4} />
                    </span>
                    Mercury
                  </div>
                  <p className="mt-3 leading-relaxed">Independent credit ratings for Stellar lending, published onchain and enforced by contract.</p>
                </div>
                {FOOT.map((col) => (
                  <div key={col.title} className="flex flex-col gap-2.5">
                    <span className="font-medium text-white">{col.title}</span>
                    {col.links.map(([label, href]) =>
                      href.startsWith("http") ? (
                        <ExtLink key={label} href={href} className="hover:text-white">
                          {label}
                        </ExtLink>
                      ) : (
                        <Link key={label} href={href} className="hover:text-white">
                          {label}
                        </Link>
                      ),
                    )}
                  </div>
                ))}
              </div>
              <div className="border-t border-white/10">
                <p className="mx-auto max-w-[1240px] px-5 py-6 text-[13px] leading-relaxed text-white/50 sm:px-8">
                  Ratings are Mercury&apos;s opinion of credit risk under methodology v{METHODOLOGY_VERSION}, not investment advice or a
                  recommendation to lend. Market data is read from Stellar mainnet. Deposits, loans and vaults run on Stellar testnet with test
                  tokens.
                </p>
              </div>
            </footer>
            <SignInDialog />
        </WalletProvider>
      </body>
    </html>
  );
}
