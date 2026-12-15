/** The Mercury mark: one square-capped line drawn as an M. */
export function Mark({
  className = "",
  color = "currentColor",
  strokeWidth = 2.2,
}: {
  className?: string;
  color?: string;
  strokeWidth?: number;
}) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M5 18V6l7 7 7-7v12"
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </svg>
  );
}
