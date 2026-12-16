import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/dm-sans/opsz.css";
import { SiteHeader } from "@/components/site-header";
import { SignInDialog } from "@/components/wallet/sign-in";
import { WalletProvider } from "@/components/wallet/wallet";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Mercury · Credit ratings for Stellar lending", template: "%s · Mercury" },
  description:
    "Mercury grades every USDC lending market on Stellar from onchain data, and runs vaults that only lend to markets that hold their grade.",
};

export const viewport: Viewport = { themeColor: "#0b1033" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistMono.variable}>
      <body className="min-h-dvh bg-paper font-sans text-ink">
        <WalletProvider>
          <SiteHeader />
          <main>{children}</main>
          <footer className="mt-28 border-t border-rule pb-24 md:pb-0">
            <div className="mx-auto flex max-w-[1180px] flex-wrap items-start justify-between gap-8 px-6 py-10 text-[14px]">
              <div className="max-w-sm">
                <span className="display text-[22px] text-ink">Mercury</span>
                <p className="mt-2 text-slate">
                  Credit grades for Stellar lending markets, published onchain. An opinion on risk, not investment advice.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-x-14 gap-y-2 sm:grid-cols-3">
                <div className="flex flex-col gap-2">
                  <span className="font-semibold text-ink">Product</span>
                  <a className="text-slate hover:text-ink" href="/">Ratings</a>
                  <a className="text-slate hover:text-ink" href="/vaults">Vaults</a>
                  <a className="text-slate hover:text-ink" href="/desk">Collateral desk</a>
                </div>
                <div className="flex flex-col gap-2">
                  <span className="font-semibold text-ink">Method</span>
                  <a className="text-slate hover:text-ink" href="/methodology">Methodology</a>
                  <a className="text-slate hover:text-ink" href="/api/markets">Raw inputs (API)</a>
                </div>
                <div className="flex flex-col gap-2">
                  <span className="font-semibold text-ink">Code</span>
                  <a className="text-slate hover:text-ink" href="https://github.com/Imdavid21/Mercury">Source</a>
                </div>
              </div>
            </div>
            <p className="mx-auto max-w-[1180px] border-t border-rule px-6 py-5 text-[13px] text-slate">
              Data: Stellar mainnet over public Soroban RPC, Blend pool and backstop contracts, the Templar Precept registry.
              Vaults run on testnet with test USDC.
            </p>
          </footer>
          <SignInDialog />
        </WalletProvider>
      </body>
    </html>
  );
}
