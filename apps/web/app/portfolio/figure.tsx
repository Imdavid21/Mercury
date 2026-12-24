/** One total. A single line on a phone, a column of its own on wider screens. */
export function Figure({ k, v, unit = "USDC", accent }: { k: string; v: string; unit?: string; accent?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-5 py-4 sm:block sm:px-8 sm:py-6">
      <dt className="text-[15px] text-fg-2 sm:text-[14px]">{k}</dt>
      <dd className={`figure text-[22px] leading-none sm:mt-2.5 sm:text-[28px] ${accent ? "text-brand" : ""}`}>
        {v} <span className="font-sans text-[13px] font-normal tracking-normal text-fg-3 sm:text-[14px]">{unit}</span>
      </dd>
    </div>
  );
}
