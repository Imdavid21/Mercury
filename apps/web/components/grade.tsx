import type { Grade } from "@/lib/rater/types";

export function gradeTone(g: Grade) {
  if (g === "AAA" || g === "AA" || g === "A") return "text-good";
  if (g === "BBB") return "text-fair";
  if (g === "BB" || g === "B") return "text-weak";
  return "text-bad";
}

export function gradeRule(g: Grade) {
  if (g === "AAA" || g === "AA" || g === "A") return "bg-good";
  if (g === "BBB") return "bg-fair";
  if (g === "BB" || g === "B") return "bg-weak";
  return "bg-bad";
}

export function GradeMark({ grade, size = "md" }: { grade: Grade; size?: "md" | "xl" }) {
  const text = size === "xl" ? "text-6xl tracking-tight" : "text-[15px]";
  return (
    <span className={`inline-flex items-center gap-2 font-mono font-semibold ${text} ${gradeTone(grade)}`}>
      <span className={`inline-block rounded-full ${gradeRule(grade)} ${size === "xl" ? "h-12 w-[3px]" : "h-3.5 w-[2px]"}`} />
      {grade}
    </span>
  );
}
