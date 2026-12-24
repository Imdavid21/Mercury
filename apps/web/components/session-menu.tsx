"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { useSyncExternalStore } from "react";
import { askEveryTime, endSession, openSession, sessionGuard, setAskEveryTime } from "@/lib/passkey-session";

function subscribe(cb: () => void) {
  window.addEventListener("mercury:passkey-session", cb);
  window.addEventListener("storage", cb);
  const t = setInterval(cb, 15_000);
  return () => {
    window.removeEventListener("mercury:passkey-session", cb);
    window.removeEventListener("storage", cb);
    clearInterval(t);
  };
}

const item = "flex cursor-default items-center justify-between gap-6 rounded-md px-3 py-2 outline-none data-[highlighted]:bg-fill";

/** Whether this passkey account is asked for each action, and a way to change that. */
export function SessionMenu({ address }: { address: string }) {
  const minutes = useSyncExternalStore(
    subscribe,
    () => Math.max(0, Math.ceil(((openSession(address)?.endsAt ?? 0) - Date.now()) / 60_000)),
    () => 0,
  );
  const ask = useSyncExternalStore(subscribe, askEveryTime, () => false);
  if (!sessionGuard()) return null;
  return (
    <>
      {minutes > 0 && (
        <Menu.Item className={item} onSelect={(e) => (e.preventDefault(), endSession())}>
          <span>
            No prompts for <span className="num">{minutes}</span> min
          </span>
          <span className="text-fg-3">End now</span>
        </Menu.Item>
      )}
      <Menu.CheckboxItem className={item} checked={ask} onCheckedChange={setAskEveryTime} onSelect={(e) => e.preventDefault()}>
        Ask me every time
        <span aria-hidden className={`relative h-[22px] w-9 rounded-full transition-colors ${ask ? "bg-white" : "bg-fill"}`}>
          <span className={`absolute top-[3px] h-4 w-4 rounded-full transition-[left] ${ask ? "left-[17px] bg-black" : "left-[3px] bg-fg-3"}`} />
        </span>
      </Menu.CheckboxItem>
      <Menu.Separator className="my-1 h-px bg-line" />
    </>
  );
}
