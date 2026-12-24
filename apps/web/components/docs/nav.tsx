"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { DOCS } from "./pages";

/** The docs contents. A side list on a desktop, a scrolling row on a phone. */
export function DocsNav() {
  const path = usePathname();
  return (
    <nav aria-label="Docs" className="max-lg:relative max-lg:-mx-5 max-lg:overflow-x-auto max-lg:px-5 sm:max-lg:-mx-8 sm:max-lg:px-8 lg:sticky lg:top-28">
      <ul className="flex gap-1.5 lg:flex-col lg:gap-1">
        {DOCS.map((d) => (
          <li key={d.href}>
            <Link
              href={d.href}
              aria-current={path === d.href ? "page" : undefined}
              className={`block whitespace-nowrap rounded-full px-4 py-2 text-[15px] font-medium transition-colors ${path === d.href ? "bg-white text-black" : "text-fg-2 hover:bg-fill hover:text-fg"}`}
            >
              {d.title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Previous and next page, at the foot of each one. */
export function DocsPager() {
  const path = usePathname();
  const i = DOCS.findIndex((d) => d.href === path);
  const prev = DOCS[i - 1];
  const next = i >= 0 ? DOCS[i + 1] : undefined;
  return (
    <div className="mt-16 flex justify-between gap-4 border-t border-line pt-6 text-[15px] font-semibold">
      {prev ? <Link href={prev.href} className="hover:text-brand">Back to {prev.title}</Link> : <span />}
      {next && <Link href={next.href} className="text-right hover:text-brand">Next, {next.title}</Link>}
    </div>
  );
}
