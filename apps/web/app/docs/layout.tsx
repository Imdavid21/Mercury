import { DocsNav, DocsPager } from "@/components/docs/nav";

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto grid max-w-[1240px] gap-6 px-4 pt-4 sm:gap-8 sm:px-8 sm:pt-8 lg:grid-cols-[190px_minmax(0,1fr)] lg:gap-14 lg:pt-14">
      <div className="min-w-0">
        <DocsNav />
      </div>
      <div className="min-w-0">
        {children}
        <DocsPager />
      </div>
    </div>
  );
}
