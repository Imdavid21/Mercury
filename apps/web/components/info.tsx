"use client";

import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

/** A small "i" that opens a note. For rules worth knowing and not worth a section. */
export function Info({ label, children, href }: { label: string; children: React.ReactNode; href?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const note = useRef<HTMLSpanElement>(null);
  const id = useId();
  // Centred under the button, then nudged so it never leaves the screen.
  useLayoutEffect(() => {
    const el = note.current;
    if (!open || !el) return;
    el.style.marginLeft = "0px";
    const b = el.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const by = b.left < 12 ? 12 - b.left : b.right > width - 12 ? width - 12 - b.right : 0;
    el.style.marginLeft = `${by}px`;
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <span ref={box} className="relative inline-flex align-middle">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={`grid size-6 place-items-center rounded-full text-[13px] font-semibold tracking-normal ring-1 ring-line-2 transition-colors ${open ? "bg-white text-black" : "text-fg-3 hover:text-fg"}`}
      >
        i
      </button>
      {open && (
        <span ref={note} id={id} role="note" className="absolute left-1/2 top-full z-30 mt-2 block w-[min(320px,80vw)] -translate-x-1/2 rounded-xl bg-surface p-5 text-left text-[14px] font-normal leading-relaxed tracking-normal text-fg-2 shadow-float ring-1 ring-line-2">
          {children}
          {href && (
            <Link href={href} className="mt-3 block font-semibold text-fg underline decoration-line-2 hover:text-brand">
              Read more
            </Link>
          )}
        </span>
      )}
    </span>
  );
}
