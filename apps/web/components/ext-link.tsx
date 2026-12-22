import type { AnchorHTMLAttributes, ReactNode } from "react";

/** Link to a page outside Mercury (block explorer, GitHub). Opens in a new tab and tells screen readers so. */
export function ExtLink({ children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { children: ReactNode }) {
  return (
    <a {...props} target="_blank" rel="noopener noreferrer">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
