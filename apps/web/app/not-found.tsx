import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-6xl px-5 pt-24">
      <h1 className="font-serif text-[44px] font-normal tracking-[-0.01em]">Market not found.</h1>
      <p className="mt-3 text-soft">It may have left the Blend reward zone, or the address is wrong.</p>
      <Link href="/" className="mt-6 inline-flex min-h-10 items-center rounded-full bg-white px-5 text-[13px] font-semibold text-ink-navy">
        Back to ratings
      </Link>
    </div>
  );
}
