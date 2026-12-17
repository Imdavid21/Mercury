/** Fallback for a read that may fail: logs where and why (visible in Vercel logs), then returns null. */
export const soft =
  (where: string) =>
  (e: unknown): null => {
    console.warn(`[mercury] ${where} failed:`, e instanceof Error ? e.message : e);
    return null;
  };
