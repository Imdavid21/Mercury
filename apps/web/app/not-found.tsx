import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-[1180px] px-6 pt-24">
      <h1 className="display text-[48px] leading-tight">That market is not on the board.</h1>
      <p className="mt-3 max-w-xl text-ink-2">It may have left the sources Mercury reads, or the address is wrong.</p>
      <Link href="/" className="mt-8 inline-flex min-h-11 items-center rounded-full bg-indigo px-5 text-[14px] font-semibold text-white hover:bg-indigo-deep">
        Back to the rating board
      </Link>
    </div>
  );
}
