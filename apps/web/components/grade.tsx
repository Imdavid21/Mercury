import type { Grade } from "@/lib/rater/types";

export type Surface = "paper" | "night";

const TONE: Record<Surface, Record<"good" | "fair" | "weak" | "bad", string>> = {
  paper: { good: "text-good", fair: "text-fair", weak: "text-weak", bad: "text-bad" },
  night: { good: "text-good-n", fair: "text-fair-n", weak: "text-weak-n", bad: "text-bad-n" },
};

export function gradeBand(g: Grade): "good" | "fair" | "weak" | "bad" {
  if (g === "AAA" || g === "AA" || g === "A") return "good";
  if (g === "BBB") return "fair";
  if (g === "BB" || g === "B") return "weak";
  return "bad";
}

export function gradeTone(g: Grade, surface: Surface = "paper") {
  return TONE[surface][gradeBand(g)];
}

export const GRADE_HEX: Record<Surface, Record<"good" | "fair" | "weak" | "bad", string>> = {
  paper: { good: "#2e7d5b", fair: "#946a10", weak: "#b4532a", bad: "#a8323e" },
  night: { good: "#9fe0c1", fair: "#f0cf84", weak: "#f4ae8e", bad: "#f28c98" },
};

export const gradeHex = (g: Grade, surface: Surface = "paper") => GRADE_HEX[surface][gradeBand(g)];

/** The grade as a serif letterform, the way a rating report prints it. */
export function GradeLetter({
  grade,
  size = 22,
  surface = "paper",
  className = "",
}: {
  grade: Grade;
  size?: number;
  surface?: Surface;
  className?: string;
}) {
  return (
    <span
      className={`serif-figure inline-block font-medium leading-none ${gradeTone(grade, surface)} ${className}`}
      style={{ fontSize: size }}
      aria-label={`Grade ${grade}`}
    >
      {grade}
    </span>
  );
}
