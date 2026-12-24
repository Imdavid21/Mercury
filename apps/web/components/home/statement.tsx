"use client";

import { motion, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { useRef } from "react";

/** One short line, set as large as the screen allows. It lights up on scroll, and the protocols Mercury reads can be flicked. */
export function Statement({ text, logos }: { text: string; logos: { src: string; name: string }[] }) {
  const ref = useRef<HTMLElement>(null);
  const still = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "center center"] });
  const p = useSpring(scrollYProgress, { stiffness: 120, damping: 28 });
  const light = useTransform(p, [0.2, 1], [0, 130]);
  const mask = useTransform(light, (v) => `linear-gradient(100deg, #000 ${v - 30}%, rgb(0 0 0 / 0.16) ${v}%)`);
  return (
    <section ref={ref} className="mx-auto max-w-[1240px] px-5 py-28 sm:px-8 lg:py-44" aria-label="Know before you lend">
      <motion.h2 className="display text-balance text-[64px] !leading-[0.95] sm:text-[104px] lg:text-[152px]" style={still ? undefined : { maskImage: mask, WebkitMaskImage: mask }}>
        {text}
      </motion.h2>
      <ul className="mt-12 flex flex-wrap gap-3" aria-label="Protocols Mercury reads">
        {logos.map((l, i) => (
          <motion.li
            key={l.name}
            drag={!still}
            dragSnapToOrigin
            dragElastic={0.6}
            whileHover={{ y: -8, rotate: i % 2 ? 5 : -5 }}
            whileTap={{ scale: 0.94 }}
            transition={{ type: "spring", stiffness: 320, damping: 14 }}
            className="flex cursor-grab touch-pan-y select-none items-center gap-2.5 rounded-full bg-fill py-2 pl-2 pr-5 text-[17px] font-semibold active:cursor-grabbing"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={l.src} alt="" draggable={false} className="size-9 rounded-full object-cover" />
            {l.name}
          </motion.li>
        ))}
      </ul>
    </section>
  );
}
