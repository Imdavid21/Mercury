"use client";

import Link from "next/link";
import { useEffect } from "react";
import { reportError } from "@/lib/report";

/** A read failed. Say what happened and offer the two ways forward. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError("page", error, error.digest);
  }, [error]);
  return (
    <div className="mx-auto max-w-[1240px] px-4 pt-10 sm:pt-16 sm:px-8 lg:pt-24">
      <h1 className="display text-[48px] sm:text-[72px]">This page could not load.</h1>
      <p className="mt-5 max-w-xl text-[19px] text-fg-2">A Stellar data source did not answer in time. Trying again usually works within a minute.</p>
      {error.digest && <p className="num mt-3 text-[14px] text-fg-3">Reference {error.digest}</p>}
      <div className="mt-8 flex gap-3">
        <button type="button" onClick={reset} className="btn btn-primary">
          Try again
        </button>
        <Link href="/" className="btn btn-secondary">
          Back to the ratings
        </Link>
      </div>
    </div>
  );
}
