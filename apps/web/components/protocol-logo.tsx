export function ProtocolLogo({ src, name, size = 18 }: { src: string | null; name: string; size?: number }) {
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={name} width={size} height={size} className="logo flex-none rounded-xs object-cover" loading="lazy" />;
}
