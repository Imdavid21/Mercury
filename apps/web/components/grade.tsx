import type { Grade } from "@/lib/rater/types";

type Band = "good" | "fair" | "weak" | "bad";

const TONE: Record<Band, string> = { good: "text-good", fair: "text-fair", weak: "text-weak", bad: "text-bad" };

/** Mirrors the grade colour tokens in globals.css, for SVG, canvas and motion values that cannot read classes. */
export const GRADE_HEX: Record<Band, string> = { good: "#45b8aa", fair: "#ffb13d", weak: "#ff8a5c", bad: "#ff7792" };

export function gradeBand(g: Grade): Band {
  if (g === "AAA" || g === "AA" || g === "A") return "good";
  if (g === "BBB") return "fair";
  if (g === "BB" || g === "B") return "weak";
  return "bad";
}

export const gradeTone = (g: Grade) => TONE[gradeBand(g)];
export const gradeHex = (g: Grade) => GRADE_HEX[gradeBand(g)];

/** The grade as a large light letterform. */
export function GradeLetter({ grade, size = 22, className = "" }: { grade: Grade; size?: number; className?: string }) {
  return (
    <span className={`figure inline-block leading-none ${gradeTone(grade)} ${className}`} style={{ fontSize: size }} aria-label={`Grade ${grade}`}>
      {grade}
    </span>
  );
}

/** A grade as plain type with one small tier dot, for tables and lists. */
export function GradeMark({ grade, className = "" }: { grade: Grade; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-[7px] text-[15px] font-medium tabular-nums text-fg ${className}`}>
      <i className="h-2 w-2 flex-none rounded-full" style={{ background: gradeHex(grade) }} aria-hidden />
      {grade}
    </span>
  );
}
