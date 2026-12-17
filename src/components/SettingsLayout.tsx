import type { ReactNode } from "react";

export function Row({ title, desc, children }: { title: string; desc?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 px-5 py-4">
      <div className="min-w-0">
        <p className="font-medium text-ink">{title}</p>
        {desc && <p className="mt-0.5 text-sm text-ink-2">{desc}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

export function Group({ id, title, aside, children }: { id: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4">
      <div className="mb-2 flex items-baseline justify-between gap-4">
        <h2 className="font-display text-md font-semibold text-ink">{title}</h2>
        {aside}
      </div>
      <div className="divide-soft rounded-[14px] bg-surface">{children}</div>
    </section>
  );
}
