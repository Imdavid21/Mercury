/** The Mercury mark on a 24 unit square: three parts of a whole, and one drop that stands on its own. */
export const MARK_PATH =
  "M11.2 11.2H2.8a8.4 8.4 0 0 1 8.4-8.4zM11.2 12.8v8.4a8.4 8.4 0 0 1-8.4-8.4zM12.8 12.8h8.4a8.4 8.4 0 0 1-8.4 8.4zM21.28 6.96a4.24 4.24 0 1 1-8.48 0a4.24 4.24 0 1 1 8.48 0z";

export function Mark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d={MARK_PATH} fill="currentColor" />
    </svg>
  );
}
