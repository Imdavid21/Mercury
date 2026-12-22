"use client";

import { useEffect } from "react";

/**
 * Loads onchain state on mount and again whenever the person comes back to the tab, so balances changed
 * elsewhere (another tab, the faucet, the keeper) show up without a reload.
 */
export function useRefresh(refresh: () => Promise<unknown>) {
  useEffect(() => {
    void refresh();
    const again = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener("focus", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [refresh]);
}
