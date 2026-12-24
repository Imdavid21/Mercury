import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "@fontsource-variable/dm-sans/opsz.css";
import "@fontsource/departure-mono/latin-400.css";
import { ErrorReporter } from "@/components/error-reporter";
import { ExtLink } from "@/components/ext-link";
import { SiteHeader } from "@/components/site-header";
import { SignInDialog } from "@/components/wallet/sign-in";
import { WalletProvider } from "@/components/wallet/wallet";
import { TESTNET, contractUrl } from "@/lib/testnet";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://mercury-ten-brown.vercel.app"),
  title: { default: "Mercury | Credit ratings for Stellar lending", template: "%s | Mercury" },
  description:
    "Independent credit ratings for every USDC lending market on Stellar, published onchain, with vaults and a borrowing desk that act on them.",
};

export const viewport: Viewport = { themeColor: "#000000" };

const REPO = "https://github.com/Imdavid21/Mercury";
const ratings = TESTNET.contracts["Mercury Ratings"];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col bg-bg font-sans text-fg">
        <ErrorReporter />
        <WalletProvider>
          <SiteHeader />
          <main id="main" tabIndex={-1} className="flex-1 outline-none">
            {children}
          </main>
          <footer className="mx-auto mt-28 w-full max-w-[1240px] px-5 pb-28 sm:px-8 md:pb-10">
            <div className="flex flex-col gap-5 border-t border-line pt-6 text-[14px] text-fg-2 md:flex-row md:items-start md:justify-between">
              <p className="max-w-[44rem] leading-relaxed">
                Ratings are Mercury&apos;s opinion of credit risk, not investment advice. Market data comes from Stellar mainnet. Supplying from Markets uses real USDC on mainnet. Borrow and Earn run on testnet with test tokens.
              </p>
              <nav className="flex flex-wrap gap-x-5 gap-y-2" aria-label="Footer">
                <Link href="/methodology" className="underline decoration-line-2 hover:text-fg">
                  Methodology
                </Link>
                <Link href="/risk" className="underline decoration-line-2 hover:text-fg">
                  Risk
                </Link>
                <Link href="/api/markets" prefetch={false} className="underline decoration-line-2 hover:text-fg">
                  Data API
                </Link>
                {ratings && (
                  <ExtLink href={contractUrl(ratings)} className="underline decoration-line-2 hover:text-fg">
                    Ratings contract
                  </ExtLink>
                )}
                <ExtLink href={REPO} className="underline decoration-line-2 hover:text-fg">
                  Source
                </ExtLink>
              </nav>
            </div>
          </footer>
          <SignInDialog />
        </WalletProvider>
      </body>
    </html>
  );
}
