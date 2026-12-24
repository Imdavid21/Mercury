"use client";

/** A wide slider with a mark on the track. Keyboard, touch and screen readers come with the native input. */
export function Dial({
  label,
  value,
  onChange,
  min,
  max,
  step,
  say,
  mark,
  tone = "var(--color-brand)",
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step: number;
  say: string;
  mark?: { at: number; text: string };
  tone?: string;
}) {
  const at = (v: number) => (v - min) / (max - min);
  // The thumb is 44px wide, so its centre runs from 22px to the far end less 22px.
  const place = (v: number) => `calc(22px + (100% - 44px) * ${at(v).toFixed(4)})`;
  return (
    <div className="relative pt-9">
      {mark && (
        <span className="absolute top-0 -translate-x-1/2 whitespace-nowrap text-[13px] text-fg-2" style={{ left: place(mark.at) }}>
          {mark.text}
        </span>
      )}
      <div className="relative h-11">
        <span className="absolute inset-x-0 top-1/2 h-3 -translate-y-1/2 overflow-hidden rounded-full bg-fill" aria-hidden>
          <span className="block h-full rounded-full transition-colors duration-300" style={{ width: place(value), background: tone }} />
        </span>
        {mark && <span className="absolute top-1/2 h-7 w-[2px] -translate-x-1/2 -translate-y-1/2 bg-white/60" style={{ left: place(mark.at) }} aria-hidden />}
        <input type="range" aria-label={label} aria-valuetext={say} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="dial absolute inset-0 h-full w-full" />
      </div>
    </div>
  );
}
