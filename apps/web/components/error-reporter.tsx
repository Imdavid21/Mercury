"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/report";

/** Reports uncaught browser errors and rejected promises. Renders nothing. */
export function ErrorReporter() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => reportError("window", e.error ?? e.message);
    const onReject = (e: PromiseRejectionEvent) => reportError("promise", e.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onReject);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onReject);
    };
  }, []);
  return null;
}
