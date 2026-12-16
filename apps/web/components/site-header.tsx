"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useMotionValueEvent, useScroll } from "motion/react";
import { useState, type ReactNode } from "react";
import { Mark } from "./mark";
import { SignInButton } from "./wallet/sign-in";

const icon = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

const NAV = [
  { href: "/", label: "Ratings", glyph: icon(<path d="M5 20V11M12 20V4M19 20v-6" />) },
  { href: "/vaults", label: "Vaults", glyph: icon(<path d="M12 3 4.5 6v5.5c0 4.6 3.1 8 7.5 9.5 4.4-1.5 7.5-4.9 7.5-9.5V6L12 3Z" />) },
  { href: "/desk", label: "Desk", glyph: icon(<><rect x="4" y="9" width="16" height="11" rx="3" /><path d="M8 9V7a4 4 0 0 1 8 0v2" /></>) },
  { href: "/methodology", label: "Method", glyph: icon(<><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20V3.5Z" /><path d="M14 3.5V8h4M9.5 13h5M9.5 16.5h5" /></>) },
];

export function SiteHeader() {
  const path = usePathname();
  const { scrollY } = useScroll();
  const [edge, setEdge] = useState(false);
  useMotionValueEvent(scrollY, "change", (y) => setEdge(y > 8));
  const isOn = (href: string) => (href === "/" ? path === "/" || path.startsWith("/markets") : path.startsWith(href));
  return (
    <>
      <header
        className={`sticky top-0 z-30 border-b transition-[background-color,border-color,backdrop-filter] duration-300 ${
          edge ? "material border-line" : "border-transparent bg-transparent"
        }`}
      >
        <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between gap-6 px-6">
          <Link href="/" className="flex items-center gap-2.5" aria-label="Mercury home">
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-brand">
              <Mark className="h-5 w-5" color="#ffffff" strokeWidth={2.4} />
            </span>
            <span className="text-[18px] font-semibold tracking-[-0.025em]">Mercury</span>
          </Link>
          <nav className="hidden items-center gap-1 text-[14px] md:flex">
            {NAV.map((n) => {
              const on = isOn(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={`relative rounded-full px-4 py-2 transition-colors ${on ? "text-fg" : "text-fg-3 hover:text-fg"}`}
                >
                  {on && (
                    <motion.span
                      layoutId="nav-pill"
                      className="absolute inset-0 rounded-full bg-white/10"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    />
                  )}
                  <span className="relative">{n.href === "/methodology" ? "Methodology" : n.label}</span>
                </Link>
              );
            })}
          </nav>
          <SignInButton />
        </div>
      </header>

      <nav
        className="material fixed inset-x-0 bottom-0 z-40 flex justify-around border-t border-line px-2 pt-1.5 md:hidden"
        style={{ paddingBottom: "calc(6px + env(safe-area-inset-bottom))" }}
        aria-label="Sections"
      >
        {NAV.map((n) => {
          const on = isOn(n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              aria-current={on ? "page" : undefined}
              className={`flex min-h-[49px] min-w-16 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition-colors active:scale-95 ${on ? "text-brand-soft" : "text-fg-3"}`}
            >
              {n.glyph}
              {n.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
