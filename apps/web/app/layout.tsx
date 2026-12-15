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
          <footer className="mt-28 border-t border-rule">
            <div className="mx-auto grid max-w-[1180px] gap-6 px-6 py-10 text-sm text-slate sm:grid-cols-[1fr_auto]">
              <p className="max-w-xl">
                Grades are computed from public onchain data and published to Stellar. They are an opinion on risk, not
                investment advice. Vaults run on testnet with test USDC.
              </p>
              <div className="flex gap-5">
                <a className="hover:text-ink" href="/methodology">Methodology</a>
                <a className="hover:text-ink" href="/api/markets">API</a>
                <a className="hover:text-ink" href="https://github.com/Imdavid21/Mercury">Source</a>
              </div>
            </div>
          </footer>
          <SignInDialog />
        </WalletProvider>
      </body>
    </html>
  );
}
