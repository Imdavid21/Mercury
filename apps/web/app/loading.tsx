/** Shown while a page reads mainnet: the shape of the page, so nothing jumps when data lands. */
export default function Loading() {
  return (
    <div className="mx-auto max-w-[1240px] animate-pulse px-4 pt-6 sm:px-8 sm:pt-10 lg:pt-14" aria-busy="true" aria-label="Loading">
      <div className="h-[72px] w-80 max-w-full rounded-lg bg-fill" />
      <div className="mt-4 h-5 w-[32rem] max-w-full rounded-sm bg-fill" />
      <div className="card mt-10 overflow-hidden">
        <div className="h-16 border-b border-line" />
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-line px-6 py-4 last:border-0">
            <div className="h-7 w-7 rounded-full bg-fill-2" />
            <div className="h-4 w-48 rounded-sm bg-fill" />
            <div className="ml-auto h-6 w-12 rounded-sm bg-fill-2" />
            <div className="h-4 w-20 rounded-sm bg-fill" />
          </div>
        ))}
      </div>
      <p className="mt-4 text-[14px] text-fg-3">Reading Stellar mainnet…</p>
    </div>
  );
}
