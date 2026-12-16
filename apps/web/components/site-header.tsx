"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useMotionValueEvent, useScroll } from "motion/react";
import { useState } from "react";
import { Mark } from "./mark";
import { SignInButton } from "./wallet/sign-in";

const NAV = [
  { href: "/", label: "Ratings" },
  { href: "/vaults", label: "Vaults" },
  { href: "/desk", label: "Desk" },
  { href: "/methodology", label: "Methodology" },
];

export function SiteHeader() {
  const path = usePathname();
  const onNight = path === "/" || path === "/vaults" || path === "/desk";
  const { scrollY } = useScroll();
  const [edge, setEdge] = useState(false);
  useMotionValueEvent(scrollY, "change", (y) => setEdge(y > 24));
  const isOn = (href: string) => (href === "/" ? path === "/" || path.startsWith("/markets") : path.startsWith(href));
  return (
    <>
    <header
      className={`sticky top-0 z-30 border-b transition-[background-color,border-color,backdrop-filter] duration-300 ${
        onNight
          ? edge
            ? "border-night-rule bg-night/80 text-white backdrop-blur-md"
            : "border-transparent bg-transparent text-white"
          : edge
            ? "border-rule bg-paper/85 text-ink backdrop-blur-md"
            : "border-transparent bg-paper text-ink"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between gap-6 px-6">
        <Link href="/" className="flex items-center gap-2.5" aria-label="Mercury home">
          <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-indigo">
            <Mark className="h-5 w-5" color="#ffffff" strokeWidth={2.4} />
          </span>
          <span className="display text-[23px] leading-none">Mercury</span>
        </Link>
        <nav className="hidden items-center gap-1 text-[14px] md:flex">
          {NAV.map((n) => {
            const on = isOn(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={`relative rounded-full px-3.5 py-2 transition-colors ${
                  on ? (onNight ? "text-white" : "text-ink") : onNight ? "text-lilac/80 hover:text-white" : "text-slate hover:text-ink"
                }`}
              >
                {on && (
                  <motion.span
                    layoutId="nav-pill"
                    className={`absolute inset-0 rounded-full ${onNight ? "bg-white/10" : "bg-paper-2"}`}
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
                <span className="relative">{n.label}</span>
              </Link>
            );
          })}
        </nav>
        <SignInButton tone={onNight ? "night" : "paper"} />
      </div>
    </header>
    <nav
      className="fixed inset-x-0 bottom-0 z-40 flex justify-around border-t border-rule bg-paper/90 px-2 pt-2.5 backdrop-blur-md md:hidden"
      style={{ paddingBottom: "calc(10px + env(safe-area-inset-bottom))" }}
      aria-label="Sections"
    >
      {NAV.map((n) => (
        <Link key={n.href} href={n.href} className={`px-3 py-1.5 text-[13px] font-semibold ${isOn(n.href) ? "text-indigo" : "text-slate"}`}>
          {n.label}
        </Link>
      ))}
    </nav>
    </>
  );
}
