import { GRADES, type Grade } from "@/lib/rater/types";
import { gradeHex } from "./grade";

export interface ScaleDot {
  id: string;
  name: string;
  grade: Grade;
  testnet?: boolean;
}

const W = 1060;
const LEFT = 40;
const RIGHT = 40;
const STEP = (W - LEFT - RIGHT) / 7;
const AXIS_Y = 150;
const x = (g: Grade) => LEFT + GRADES.indexOf(g) * STEP;

const FLOORS: { name: string; floor: Grade; y: number }[] = [
  { name: "Prime", floor: "A", y: 30 },
  { name: "Core", floor: "BBB", y: 62 },
  { name: "Yield", floor: "BB", y: 94 },
];

/** The grade scale with each vault's floor marked, and every rated market placed at its grade. */
export function FloorScale({ dots }: { dots: ScaleDot[] }) {
  const stacks = new Map<Grade, number>();
  const h = AXIS_Y + 40 + Math.max(1, ...GRADES.map((g) => dots.filter((d) => d.grade === g).length)) * 22;
  return (
    <svg viewBox={`0 0 ${W} ${h}`} className="w-full" role="img" aria-label="Each vault's grade floor on the rating scale, with every rated market placed at its grade">
      {FLOORS.map((f) => (
        <g key={f.name}>
          <line x1={x(f.floor)} x2={x("AAA")} y1={f.y} y2={f.y} stroke="#2973ff" strokeWidth={8} strokeLinecap="round" opacity={0.9} />
          <circle cx={x(f.floor)} cy={f.y} r={7} fill="#15181a" stroke="#fafafa" strokeWidth={2} />
          <text x={x(f.floor) - 16} y={f.y + 5} textAnchor="end" fill="#fafafa" fontSize={15} fontWeight={500}>
            {f.name}
          </text>
          <line x1={x(f.floor)} x2={x(f.floor)} y1={f.y + 8} y2={AXIS_Y - 10} stroke="rgb(255 255 255 / 0.25)" strokeDasharray="2 4" />
        </g>
      ))}
      <line x1={LEFT} x2={W - RIGHT} y1={AXIS_Y} y2={AXIS_Y} stroke="rgb(255 255 255 / 0.25)" />
      {GRADES.map((g) => (
        <g key={g}>
          <line x1={x(g)} x2={x(g)} y1={AXIS_Y - 5} y2={AXIS_Y + 5} stroke="rgb(255 255 255 / 0.25)" />
          <text x={x(g)} y={AXIS_Y + 26} textAnchor="middle" fontSize={16} fontWeight={500} fill={gradeHex(g)}>
            {g}
          </text>
        </g>
      ))}
      {dots.map((d) => {
        const n = stacks.get(d.grade) ?? 0;
        stacks.set(d.grade, n + 1);
        const cy = AXIS_Y + 48 + n * 22;
        return (
          <g key={d.id}>
            <circle cx={x(d.grade)} cy={cy} r={6} fill={d.testnet ? "#2973ff" : "none"} stroke={d.testnet ? "#fafafa" : gradeHex(d.grade)} strokeWidth={2} />
            <text
              x={GRADES.indexOf(d.grade) >= 6 ? x(d.grade) - 13 : x(d.grade) + 13}
              y={cy + 4}
              fontSize={12}
              fill="rgb(255 255 255 / 0.72)"
              textAnchor={GRADES.indexOf(d.grade) >= 6 ? "end" : "start"}
            >
              <title>{d.name}</title>
              {d.name.length > 16 ? `${d.name.slice(0, 15)}…` : d.name}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
