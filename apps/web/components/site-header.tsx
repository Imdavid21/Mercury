"use client";

import { Avatar } from "./avatar";
import { NetworkSwitch } from "./network";
import * as Menu from "@radix-ui/react-dropdown-menu";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Mark } from "./mark";
import { SESSION_LABEL, useWallet } from "./wallet/wallet";

// Signing code comes with it, so it loads only for people who signed in with a passkey.
const SessionMenu = dynamic(() => import("./session-menu").then((m) => m.SessionMenu), { ssr: false });

const icon = (d: React.ReactNode) => (
  <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

// Markets is the default tab: the prerendered home page does not always report "/" as its path.
const NAV = [
  { href: "/", label: "Markets", match: (p: string) => !["/borrow", "/earn", "/docs", "/portfolio"].some((x) => p.startsWith(x)), glyph: icon(<path d="M5 20V11M12 20V4M19 20v-6" />) },
  { href: "/borrow", label: "Borrow", match: (p: string) => p.startsWith("/borrow"), glyph: icon(<><rect x="4" y="9" width="16" height="11" rx="3" /><path d="M8 9V7a4 4 0 0 1 8 0v2" /></>) },
  { href: "/earn", label: "Earn", match: (p: string) => p.startsWith("/earn"), glyph: icon(<path d="M12 3 4.5 6v5.5c0 4.6 3.1 8 7.5 9.5 4.4-1.5 7.5-4.9 7.5-9.5V6L12 3Z" />) },
  { href: "/portfolio", label: "Portfolio", match: (p: string) => p.startsWith("/portfolio"), glyph: icon(<><path d="M12 4a8 8 0 1 0 8 8h-8V4Z" /><path d="M15.5 3.7a8 8 0 0 1 4.8 4.8h-4.8V3.7Z" /></>) },
];

export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

function AccountButton() {
  const w = useWallet();
  if (!w.session) {
    return (
      <button type="button" onClick={w.openDialog} className="btn btn-primary btn-sm">
        Sign in
      </button>
    );
  }
  const a = w.session.address;
  return (
    <Menu.Root>
      <Menu.Trigger className="material flex items-center gap-2 rounded-full p-1.5 sm:pr-4 text-[15px] font-medium text-fg ring-1 ring-line-2 transition-colors hover:bg-fill data-[state=open]:bg-fill">
        <Avatar address={a} roll={w.roll} size={30} />
        <span className="num max-sm:hidden">{short(a)}</span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={8} className="z-50 min-w-[230px] rounded-xl bg-surface p-1.5 text-[15px] shadow-float">
          <div className="px-3 pb-2 pt-1.5">
            <div className="font-medium">{SESSION_LABEL[w.session.kind]}</div>
            <div className="num text-[13px] text-fg-3">{short(a)}</div>
          </div>
          <Menu.Separator className="my-1 h-px bg-line" />
          <Menu.Item className="cursor-default rounded-md px-3 py-2 outline-none data-[highlighted]:bg-fill" onSelect={() => void navigator.clipboard?.writeText(a)}>
            Copy address
          </Menu.Item>
          <Menu.Separator className="my-1 h-px bg-line" />
          {w.session.kind === "passkey" && <SessionMenu address={a} />}
          <Menu.Item className="cursor-default rounded-md px-3 py-2 text-bad outline-none data-[highlighted]:bg-fill" onSelect={() => void w.signOut()}>
            Sign out
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function SiteHeader() {
  const path = usePathname() ?? "/";
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 bg-black/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-4 px-4 sm:px-8 md:h-[76px]">
          <Link href="/" className="flex items-center gap-2 text-[20px] font-bold tracking-[-0.03em] text-fg">
            <Mark className="h-7 w-7" strokeWidth={3} />
            Mercury
          </Link>
          <nav className="material absolute left-1/2 hidden -translate-x-1/2 items-center gap-1 rounded-full p-1.5 ring-1 ring-line-2 md:flex" aria-label="Main">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={n.match(path) ? "page" : undefined}
                className={`rounded-full px-3 py-2 text-[15px] lg:px-4 font-medium transition-colors ${n.match(path) ? "bg-white text-black" : "text-fg-2 hover:text-fg"}`}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2.5">
            <NetworkSwitch />
            <AccountButton />
          </div>
        </div>
      </header>

      <nav className="material fixed inset-x-0 bottom-0 z-40 border-t border-line pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Main, mobile">
        <div className="grid grid-cols-4">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={`flex flex-col items-center gap-0.5 pb-2 pt-2.5 text-[12px] font-medium ${n.match(path) ? "text-fg" : "text-fg-3"}`}>
              {n.glyph}
              {n.label}
            </Link>
          ))}
        </div>
      </nav>
    </>
  );
}
