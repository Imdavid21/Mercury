"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Mark } from "./mark";
import { useWallet } from "./wallet/wallet";

const icon = (d: React.ReactNode) => (
  <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

const NAV = [
  { href: "/", label: "Markets", match: (p: string) => p === "/" || p.startsWith("/markets") || p.startsWith("/assets"), glyph: icon(<path d="M5 20V11M12 20V4M19 20v-6" />) },
  { href: "/borrow", label: "Borrow", match: (p: string) => p.startsWith("/borrow"), glyph: icon(<><rect x="4" y="9" width="16" height="11" rx="3" /><path d="M8 9V7a4 4 0 0 1 8 0v2" /></>) },
  { href: "/earn", label: "Earn", match: (p: string) => p.startsWith("/earn"), glyph: icon(<path d="M12 3 4.5 6v5.5c0 4.6 3.1 8 7.5 9.5 4.4-1.5 7.5-4.9 7.5-9.5V6L12 3Z" />) },
  { href: "/methodology", label: "Methodology", match: (p: string) => p.startsWith("/methodology"), glyph: null },
];

export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/** A small deterministic avatar from the account address. */
export function Avatar({ address, size = 30 }: { address: string; size?: number }) {
  let h = 0;
  for (const c of address) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const hue = h % 360;
  return (
    <span
      aria-hidden
      className="inline-block flex-none rounded-full"
      style={{ width: size, height: size, background: `linear-gradient(135deg, hsl(${hue} 70% 62%), hsl(${(hue + 50) % 360} 72% 44%))` }}
    />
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
      <Menu.Trigger className="flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-[14px] font-medium text-fg ring-1 ring-line-2 transition-colors hover:bg-fill data-[state=open]:bg-fill">
        <Avatar address={a} size={26} />
        <span className="num">{short(a)}</span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={8} className="z-50 min-w-[220px] rounded-[12px] bg-solid p-1.5 text-[14.5px] shadow-float">
          <div className="px-3 pb-2 pt-1.5">
            <div className="font-medium">{w.session.kind === "passkey" ? "Passkey account" : "Stellar wallet"}</div>
            <div className="num text-[13px] text-fg-3">{short(a)} · Testnet</div>
          </div>
          <Menu.Separator className="my-1 h-px bg-line" />
          <Menu.Item asChild>
            <Link href="/account" className="block rounded-[8px] px-3 py-2 outline-none data-[highlighted]:bg-fill">
              Account
            </Link>
          </Menu.Item>
          <Menu.Item className="cursor-default rounded-[8px] px-3 py-2 outline-none data-[highlighted]:bg-fill" onSelect={() => void navigator.clipboard?.writeText(a)}>
            Copy address
          </Menu.Item>
          <Menu.Separator className="my-1 h-px bg-line" />
          <Menu.Item className="cursor-default rounded-[8px] px-3 py-2 text-bad outline-none data-[highlighted]:bg-fill" onSelect={() => void w.signOut()}>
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
      <header className="material sticky top-0 z-40 border-b border-line">
        <div className="mx-auto flex h-[60px] max-w-[1240px] items-center gap-8 px-5 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5 text-[17px] font-semibold tracking-[-0.02em] text-fg">
            <span className="grid h-7 w-7 place-items-center rounded-[8px] bg-gradient-to-b from-[#8ea5ff] to-[#5b72f5] text-white shadow-[0_0_18px_-4px_rgb(110_139_255/0.8)]">
              <Mark className="h-[18px] w-[18px]" strokeWidth={2.4} />
            </span>
            Mercury
          </Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={n.match(path) ? "page" : undefined}
                className={`rounded-[8px] px-3 py-1.5 text-[14.5px] font-medium transition-colors ${n.match(path) ? "bg-fill text-fg" : "text-fg-2 hover:text-fg"}`}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden items-center gap-1.5 text-[13px] text-fg-3 lg:flex">
              <i className="live-dot h-[7px] w-[7px] rounded-full bg-good" />
              Mainnet ratings · Testnet actions
            </span>
            <AccountButton />
          </div>
        </div>
      </header>

      <nav className="material fixed inset-x-0 bottom-0 z-40 border-t border-line pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Main">
        <div className="grid grid-cols-4">
          {NAV.filter((n) => n.glyph).map((n) => (
            <Link key={n.href} href={n.href} className={`flex flex-col items-center gap-0.5 pb-2 pt-2.5 text-[11px] font-medium ${n.match(path) ? "text-brand" : "text-fg-3"}`}>
              {n.glyph}
              {n.label}
            </Link>
          ))}
          {w.session ? (
            <Link href="/account" className={`flex flex-col items-center gap-0.5 pb-2 pt-2.5 text-[11px] font-medium ${path.startsWith("/account") ? "text-brand" : "text-fg-3"}`}>
              <Avatar address={w.session.address} size={22} />
              Account
            </Link>
          ) : (
            <button type="button" onClick={w.openDialog} className="flex flex-col items-center gap-0.5 pb-2 pt-2.5 text-[11px] font-medium text-fg-3">
              {icon(<><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c1.2-3.6 3.8-5.5 7-5.5s5.8 1.9 7 5.5" /></>)}
              Sign in
            </button>
          )}
        </div>
      </nav>
    </>
  );
}
