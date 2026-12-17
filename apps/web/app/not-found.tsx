import Link from "next/link";

export const metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-[1240px] px-5 pt-24 sm:px-8">
      <h1 className="display text-[40px]">Nothing rated at this address.</h1>
      <p className="mt-3 max-w-xl text-fg-2">The market may have left the sources Mercury reads, or the link is wrong.</p>
      <Link href="/" className="btn btn-primary mt-8">
        Back to the ratings
      </Link>
    </div>
  );
}
