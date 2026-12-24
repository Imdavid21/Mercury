export function Figure({ k, v, unit = "USDC", accent }: { k: string; v: string; unit?: string; accent?: boolean }) {
  return (
    <div className="px-6 py-5 sm:px-8 sm:py-6">
      <dt className="text-[14px] text-fg-2">{k}</dt>
      <dd className={`figure mt-2.5 text-[28px] leading-none ${accent ? "text-brand" : ""}`}>
        {v} <span className="font-sans text-[14px] font-normal tracking-normal text-fg-3">{unit}</span>
      </dd>
    </div>
  );
}
