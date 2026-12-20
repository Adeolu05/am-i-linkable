// A result sheet: a heading row (title on the left, a status on the right)
// over the report's body. Purely presentational.

import type { ReactNode } from "react";

export function Panel({
  title,
  status,
  statusClassName = "text-ink-muted",
  className = "",
  children,
  ...rest
}: {
  title: ReactNode;
  status?: ReactNode;
  statusClassName?: string;
  className?: string;
  children: ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, "title">) {
  return (
    <section className={`sheet ${className}`} {...rest}>
      <div className="sheet-head">
        <span className="min-w-0 truncate font-medium text-ink">{title}</span>
        {status !== undefined && <span className={`ml-auto shrink-0 ${statusClassName}`}>{status}</span>}
      </div>
      {children}
    </section>
  );
}

/** A section heading in the serif voice, with a rule running to the right. */
export function SectionHead({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div className="mb-5 flex items-baseline gap-4">
      <h2 id={id} className="serif shrink-0 text-[24px] leading-tight">
        {children}
      </h2>
      <span className="h-px flex-1 self-center bg-line" aria-hidden="true" />
    </div>
  );
}
