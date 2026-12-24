/** Shared pieces of the docs pages. */
export function Title({ children, lead }: { children: React.ReactNode; lead: React.ReactNode }) {
  return (
    <>
      <h1 className="display text-[44px] sm:text-[60px]">{children}</h1>
      <p className="mt-5 max-w-[42rem] text-[19px] leading-relaxed text-fg-2">{lead}</p>
    </>
  );
}

export function H2({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="display mt-14 scroll-mt-24 text-[28px] sm:text-[34px]">
      {children}
    </h2>
  );
}

export function P({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 max-w-[44rem] leading-relaxed text-fg-2">{children}</p>;
}

export function Code({ children, label }: { children: string; label: string }) {
  return (
    <pre tabIndex={0} aria-label={label} className="card relative mt-5 overflow-x-auto p-5 text-[13px] leading-[1.7] text-fg-2 sm:p-6">
      <code className="font-mono">{children}</code>
    </pre>
  );
}

export function Table({ label, head, rows }: { label: string; head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="card mt-5 overflow-x-auto">
      <table className="table w-full min-w-[600px] text-[15px]" aria-label={label}>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} className={i === 0 ? "!pl-6" : i === head.length - 1 ? "!pr-6" : ""}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, k) => (
            <tr key={k}>
              {r.map((c, i) => (
                <td key={i} className={`${i === 0 ? "!pl-6 font-semibold" : "leading-relaxed text-fg-2"} ${i === r.length - 1 ? "!pr-6" : ""}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const Mono = ({ children }: { children: React.ReactNode }) => <code className="font-mono text-[13px] text-fg">{children}</code>;
