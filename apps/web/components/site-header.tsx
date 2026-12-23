"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Mark } from "./mark";
import { SESSION_LABEL, useWallet } from "./wallet/wallet";

const icon = (d: React.ReactNode) => (
  <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

// Markets is the default tab: the prerendered home page does not always report "/" as its path.
const NAV = [
  { href: "/", label: "Markets", match: (p: string) => !["/borrow", "/earn", "/methodology", "/account", "/risk"].some((x) => p.startsWith(x)), glyph: icon(<path d="M5 20V11M12 20V4M19 20v-6" />) },
  { href: "/borrow", label: "Borrow", match: (p: string) => p.startsWith("/borrow"), glyph: icon(<><rect x="4" y="9" width="16" height="11" rx="3" /><path d="M8 9V7a4 4 0 0 1 8 0v2" /></>) },
  { href: "/earn", label: "Earn", match: (p: string) => p.startsWith("/earn"), glyph: icon(<path d="M12 3 4.5 6v5.5c0 4.6 3.1 8 7.5 9.5 4.4-1.5 7.5-4.9 7.5-9.5V6L12 3Z" />) },
  { href: "/methodology", label: "Methodology", match: (p: string) => p.startsWith("/methodology") || p.startsWith("/risk"), glyph: null },
];

export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/** The account's marker: the first two characters of its address in a glass disc. */
export function Avatar({ address, size = 30 }: { address: string; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-grid flex-none place-items-center rounded-full bg-fill-2 font-mono text-fg"
      style={{ width: size, height: size, fontSize: Math.max(10, size * 0.36) }}
    >
      {address.slice(0, 2)}
    </span>
  );
}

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
      <Menu.Trigger className="material flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-4 text-[15px] font-medium text-fg ring-1 ring-line-2 transition-colors hover:bg-fill data-[state=open]:bg-fill">
        <Avatar address={a} size={30} />
        <span className="num">{short(a)}</span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={8} className="z-50 min-w-[230px] rounded-xl bg-surface p-1.5 text-[15px] shadow-float">
          <div className="px-3 pb-2 pt-1.5">
            <div className="font-medium">{SESSION_LABEL[w.session.kind]}</div>
            <div className="num text-[13px] text-fg-3">{short(a)} on testnet</div>
          </div>
          <Menu.Separator className="my-1 h-px bg-line" />
          <Menu.Item asChild>
            <Link href="/account" className="block rounded-md px-3 py-2 outline-none data-[highlighted]:bg-fill">
              Account
            </Link>
          </Menu.Item>
          <Menu.Item className="cursor-default rounded-md px-3 py-2 outline-none data-[highlighted]:bg-fill" onSelect={() => void navigator.clipboard?.writeText(a)}>
            Copy address
          </Menu.Item>
          <Menu.Separator className="my-1 h-px bg-line" />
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
  const w = useWallet();
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 bg-black/80 backdrop-blur-xl">
        <div className="mx-auto flex h-[76px] max-w-[1240px] items-center justify-between gap-4 px-5 sm:px-8">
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
                className={`rounded-full px-4 py-2 text-[15px] font-medium transition-colors ${n.match(path) ? "bg-white text-black" : "text-fg-2 hover:text-fg"}`}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <AccountButton />
        </div>
      </header>

      <nav className="material fixed inset-x-0 bottom-0 z-40 border-t border-line pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Main, mobile">
        <div className="grid grid-cols-4">
          {NAV.filter((n) => n.glyph).map((n) => (
            <Link key={n.href} href={n.href} className={`flex flex-col items-center gap-0.5 pb-2 pt-2.5 text-[12px] font-medium ${n.match(path) ? "text-fg" : "text-fg-3"}`}>
              {n.glyph}
              {n.label}
            </Link>
          ))}
          {w.session ? (
            <Link href="/account" className={`flex flex-col items-center gap-0.5 pb-2 pt-2.5 text-[12px] font-medium ${path.startsWith("/account") ? "text-fg" : "text-fg-3"}`}>
              <Avatar address={w.session.address} size={22} />
              Account
            </Link>
          ) : (
            <button type="button" onClick={w.openDialog} className="flex flex-col items-center gap-0.5 pb-2 pt-2.5 text-[12px] font-medium text-fg-3">
              {icon(<><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c1.2-3.6 3.8-5.5 7-5.5s5.8 1.9 7 5.5" /></>)}
              Sign in
            </button>
          )}
        </div>
      </nav>
    </>
  );
}
