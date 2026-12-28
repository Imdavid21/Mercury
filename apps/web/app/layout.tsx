import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "@fontsource-variable/dm-sans/opsz.css";
import "@fontsource/departure-mono/latin-400.css";
import { ErrorReporter } from "@/components/error-reporter";
import { NetworkProvider } from "@/components/network";
import { SiteHeader } from "@/components/site-header";
import { SignInDialog } from "@/components/wallet/sign-in";
import { WalletProvider } from "@/components/wallet/wallet";
import "./globals.css";

export const metadata: Metadata = {
  // Phones otherwise turn figures into call and calendar links, which changes the page under React.
  formatDetection: { telephone: false, date: false, address: false, email: false },
  metadataBase: new URL("https://mercury-ten-brown.vercel.app"),
  title: { default: "Mercury | Credit ratings for Stellar lending", template: "%s | Mercury" },
  description:
    "Independent credit ratings for every USDC lending market on Stellar, published onchain, with vaults and a borrowing desk that act on them.",
};

export const viewport: Viewport = { themeColor: "#000000" };


export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col bg-bg font-sans text-fg">
        <ErrorReporter />
        <WalletProvider>
          <NetworkProvider>
          <SiteHeader />
          <main id="main" tabIndex={-1} className="flex-1 outline-none">
            {children}
          </main>
          <footer className="mx-auto mt-16 w-full max-w-[1240px] px-4 pb-24 sm:mt-28 sm:px-8 md:pb-10">
            <div className="flex flex-col justify-between gap-5 border-t border-line pt-6 text-[14px] text-fg-2 md:flex-row md:items-start md:justify-between">
              <p className="max-w-[44rem] leading-relaxed">
                Ratings are Mercury&apos;s opinion of credit risk, not investment advice.
              </p>
              <Link href="/docs" className="underline decoration-line-2 hover:text-fg">
                Docs
              </Link>
            </div>
          </footer>
          <SignInDialog />
          </NetworkProvider>
        </WalletProvider>
      </body>
    </html>
  );
}
