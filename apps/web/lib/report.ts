/** Send a browser error to /api/report, which writes it to the Vercel log. Never throws. */
export function reportError(kind: string, e: unknown, digest?: string) {
  try {
    const err = e instanceof Error ? e : new Error(typeof e === "string" ? e : JSON.stringify(e));
    const body = JSON.stringify({ kind, message: err.message, stack: err.stack, digest, page: location.pathname + location.search });
    if (!navigator.sendBeacon?.("/api/report", new Blob([body], { type: "application/json" }))) {
      void fetch("/api/report", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => undefined);
    }
  } catch {
    // Reporting must never break the page.
  }
}
