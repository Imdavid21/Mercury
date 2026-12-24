"use client";

import { motion, useReducedMotion } from "motion/react";

/** The protocols Mercury reads. Each one can be picked up and flicked, and springs back. */
export function Protocols({ logos }: { logos: { src: string; name: string }[] }) {
  const still = useReducedMotion();
  return (
    <ul className="flex flex-wrap gap-1.5 sm:gap-2.5" aria-label="Protocols Mercury reads">
      {logos.map((l, i) => (
        <motion.li
          key={l.name}
          drag={!still}
          dragSnapToOrigin
          dragElastic={0.6}
          whileHover={{ y: -5, rotate: i % 2 ? 4 : -4 }}
          whileTap={{ scale: 0.94 }}
          transition={{ type: "spring", stiffness: 320, damping: 14 }}
          className="material flex cursor-grab touch-pan-y select-none items-center gap-1.5 rounded-full py-1 pl-1 pr-3 text-[13px] font-medium ring-1 ring-line-2 active:cursor-grabbing sm:gap-2 sm:py-1.5 sm:pl-1.5 sm:pr-4 sm:text-[15px]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={l.src} alt="" draggable={false} className="size-6 rounded-full object-cover sm:size-7" />
          {l.name}
        </motion.li>
      ))}
    </ul>
  );
}
