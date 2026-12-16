import type { Grade } from "@/lib/rater/types";

type Band = "good" | "fair" | "weak" | "bad";

const TONE: Record<Band, string> = { good: "text-good", fair: "text-fair", weak: "text-weak", bad: "text-bad" };
const TINT: Record<Band, string> = {
  good: "bg-[#e6f4ee] text-good",
  fair: "bg-[#e5f1f4] text-fair",
  weak: "bg-[#fbf1e2] text-weak",
  bad: "bg-[#fbe9e6] text-bad",
};

/** Mirrors the grade tokens in globals.css for SVG and motion values that cannot read classes. */
export const GRADE_HEX: Record<Band, string> = { good: "#0f8a5f", fair: "#17788c", weak: "#b26b12", bad: "#c2412d" };

export function gradeBand(g: Grade): Band {
  if (g === "AAA" || g === "AA" || g === "A") return "good";
  if (g === "BBB") return "fair";
  if (g === "BB" || g === "B") return "weak";
  return "bad";
}

export const isInvestmentGrade = (g: Grade) => gradeBand(g) === "good" || gradeBand(g) === "fair";
export const gradeTone = (g: Grade) => TONE[gradeBand(g)];
export const gradeHex = (g: Grade) => GRADE_HEX[gradeBand(g)];

/** The grade set large, for report headers. */
export function GradeLetter({ grade, size = 22, className = "" }: { grade: Grade; size?: number; className?: string }) {
  return (
    <span className={`figure inline-block leading-none ${gradeTone(grade)} ${className}`} style={{ fontSize: size }} aria-label={`Grade ${grade}`}>
      {grade}
    </span>
  );
}

/** A grade as a tinted tag, for tables and lists. */
export function GradeMark({ grade, className = "" }: { grade: Grade; className?: string }) {
  return (
    <span
      className={`inline-flex h-[26px] min-w-[46px] items-center justify-center rounded-[7px] px-2 text-[13.5px] font-semibold tabular-nums tracking-[0.01em] ${TINT[gradeBand(grade)]} ${className}`}
      aria-label={`Grade ${grade}`}
    >
      {grade}
    </span>
  );
}
