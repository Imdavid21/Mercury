import type { Metadata } from "next";
import { GeistMono } from "geist/font/mono";
import Link from "next/link";
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/dm-sans/opsz.css";
import { Mark } from "@/components/mark";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Mercury · Credit ratings for Stellar lending", template: "%s · Mercury" },
  description:
    "Mercury grades every USDC lending market on Stellar from onchain data, and runs vaults that only lend to markets that meet their grade.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistMono.variable}>
      <body className="min-h-dvh font-sans">
        <header className="sticky top-0 z-20 border-b border-line/70 bg-base/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo">
                <Mark className="h-5 w-5" color="#ffffff" strokeWidth={2.4} />
              </span>
              <span className="font-serif text-[22px] font-medium tracking-[-0.02em]">Mercury</span>
            </Link>
            <nav className="flex items-center gap-1 text-sm text-soft">
              <NavLink href="/">Ratings</NavLink>
              <NavLink href="/vaults">Vaults</NavLink>
              <NavLink href="/methodology">Methodology</NavLink>
            </nav>
          </div>
        </header>
        <main>{children}</main>
        <footer className="mt-24 border-t border-line">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-8 text-sm text-faint sm:flex-row sm:items-center sm:justify-between">
            <span>Grades come from public onchain data. They are an opinion, not investment advice.</span>
            <a className="transition hover:text-soft" href="https://github.com/Imdavid21/Mercury">
              Source on GitHub
            </a>
          </div>
        </footer>
      </body>
    </html>
  );
}

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="rounded-full px-3.5 py-2 transition hover:bg-white/5 hover:text-ink">
      {children}
    </Link>
  );
}
