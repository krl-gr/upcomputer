import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "../lib/utils";

/** One tile of the computer page. */
export function ComputerCard(props: {
  readonly icon: LucideIcon;
  readonly title: string;
  readonly aside?: ReactNode;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const { icon: Icon, title, aside, className, children } = props;
  return (
    <section
      aria-label={title}
      className={cn(
        "flex min-w-0 flex-col rounded-xl border border-border bg-card px-4 pt-3 pb-3.5 shadow-xs/5 dark:shadow-none",
        className,
      )}
    >
      <header className="mb-2 flex h-5 shrink-0 items-center gap-1.5 text-muted-foreground">
        <Icon aria-hidden className="size-3.5 shrink-0" />
        <h2 className="truncate text-sm font-medium">{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}
