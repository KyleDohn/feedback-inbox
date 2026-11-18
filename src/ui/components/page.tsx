import Link from "next/link";
import type { ReactNode } from "react";

/** A page's title row, with optional context on the right. */
export function PageHeader({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="m-0 max-w-title text-xl tracking-tight">{title}</h1>
        {aside && <span className="text-md text-muted">{aside}</span>}
      </div>
      {children && <div className="text-muted">{children}</div>}
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="self-start text-md text-muted hover:text-ink">
      {children}
    </Link>
  );
}

/** A quiet link, for secondary navigation. */
export function QuietLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="self-start text-md text-muted hover:text-ink">
      {children}
    </Link>
  );
}
