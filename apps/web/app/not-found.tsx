import Link from "next/link";

export const metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-[1240px] px-4 pt-10 sm:pt-16 sm:px-8 lg:pt-24">
      <h1 className="display max-w-[14ch] text-[48px] sm:text-[72px]">Nothing rated at this address.</h1>
      <p className="mt-5 max-w-xl text-[19px] text-fg-2">The link is wrong, or the market has left the sources Mercury reads.</p>
      <Link href="/" className="btn btn-primary mt-8">
        Back to the ratings
      </Link>
    </div>
  );
}
