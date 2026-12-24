import { useId } from "react";

/** A small repeatable random source, seeded by text. */
function seeded(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

/**
 * An account's picture: droplets of colour that ran together, drawn from the address. The same account always gets
 * the same one. `roll` draws another for people who want a different face.
 */
export function Avatar({ address, roll = 0, size = 30, className = "" }: { address: string; roll?: number; size?: number; className?: string }) {
  const id = useId().replace(/[^\w-]/g, "");
  const r = seeded(`${address}:${roll}`);
  const hue = Math.floor(r() * 360);
  const step = 40 + r() * 100;
  const n = (v: number) => v.toFixed(1);
  const tint = (k: number, l: number, c: number) => `oklch(${l} ${c} ${Math.round((hue + step * k) % 360)})`;
  const drops = Array.from({ length: 5 }, (_, k) => ({ x: n(12 + r() * 76), y: n(12 + r() * 76), s: n(17 + r() * 19), fill: tint((k % 3) + 1, 0.68 + r() * 0.24, 0.1 + r() * 0.1) }));
  const turn = Math.floor(r() * 360);
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={`block flex-none rounded-full ${className}`}>
      <defs>
        <linearGradient id={`${id}g`} gradientTransform={`rotate(${turn} .5 .5)`}>
          <stop offset="0" stopColor={tint(0, 0.78, 0.15)} />
          <stop offset="1" stopColor={tint(1, 0.38, 0.13)} />
        </linearGradient>
        <radialGradient id={`${id}l`} cx=".32" cy=".24" r=".8">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset=".45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".28" />
        </radialGradient>
        <filter id={`${id}f`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="7" />
          <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 16 -6" />
        </filter>
        <clipPath id={`${id}c`}>
          <circle cx="50" cy="50" r="50" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}c)`}>
        <rect width="100" height="100" fill={`url(#${id}g)`} />
        <g filter={`url(#${id}f)`}>
          {drops.map((d, k) => (
            <circle key={k} cx={d.x} cy={d.y} r={d.s} fill={d.fill} />
          ))}
        </g>
        <rect width="100" height="100" fill={`url(#${id}l)`} />
      </g>
    </svg>
  );
}
