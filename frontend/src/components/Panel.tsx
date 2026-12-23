import type { ReactNode } from "react";

type PanelProps = {
  title: string;
  aside?: ReactNode;
  footer: ReactNode;
  children: ReactNode;
};

export function Panel({ title, aside, footer, children }: PanelProps) {
  return (
    <section
      aria-label={title}
      className="flex h-[26rem] min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface lg:h-auto"
    >
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line px-5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {aside}
      </header>
      <div className="min-h-0 flex-1">{children}</div>
      <footer className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-line px-5 py-3 text-xs text-muted">
        {footer}
      </footer>
    </section>
  );
}
