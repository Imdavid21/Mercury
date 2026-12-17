import type { AnchorHTMLAttributes, ReactNode } from "react";

/** Link to a page outside Mercury (block explorer, GitHub). Opens in a new tab and says so. */
export function ExtLink({ children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { children: ReactNode }) {
  return (
    <a {...props} target="_blank" rel="noopener noreferrer">
      {children}
      <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" className="ml-1 inline-block align-baseline opacity-60">
        <path d="M3.5 1.5h5v5M8.5 1.5 2 8" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
