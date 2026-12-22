"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/report";

/** Last resort when the root layout itself fails: report it and offer a reload. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError("root", error, error.digest);
  }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "96px 24px", maxWidth: 640, margin: "0 auto", background: "#000", color: "#fff" }}>
        <h1 style={{ fontSize: 32, margin: 0 }}>Mercury could not load.</h1>
        <p style={{ color: "rgba(255,255,255,0.66)", lineHeight: 1.6 }}>Something failed before the page could draw. It has been reported. Try again in a moment.</p>
        <button type="button" onClick={reset} style={{ marginTop: 16, padding: "10px 18px", borderRadius: 999, border: 0, background: "#fff", color: "#000", fontWeight: 600, fontSize: 15 }}>
          Try again
        </button>
      </body>
    </html>
  );
}
