import type { ComponentProps, ReactNode } from "react";

import { cn } from "../../../../../apps/web/src/lib/utils.ts";

/**
 * The state beside the viewer's floating menu button: an old version, an update on its way,
 * annotating, comparing. One at a time, and none while the latest version is on screen.
 */
export function ArtifactPill(props: { readonly children: ReactNode; readonly state: string }) {
  return (
    <div
      className="flex h-8 min-w-0 items-center gap-1.5 rounded-full border border-border/80 bg-popover px-3 text-xs font-medium whitespace-nowrap text-foreground shadow-[0_6px_18px_-6px_rgb(0_0_0/0.24),0_2px_5px_-2px_rgb(0_0_0/0.12)] dark:border-white/12 dark:bg-[color-mix(in_srgb,var(--popover),white_10%)] dark:shadow-[0_8px_22px_-6px_rgb(0_0_0/0.8),0_2px_6px_-2px_rgb(0_0_0/0.6)]"
      data-artifact-pill={props.state}
    >
      {props.children}
    </div>
  );
}

/** An action in the pill; the main one is blue. */
export function ArtifactPillButton({
  main = false,
  className,
  ...props
}: ComponentProps<"button"> & { readonly main?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        "-mx-1 inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-full px-1 outline-none hover:underline hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring",
        main && "text-info-foreground",
        className,
      )}
      {...props}
    />
  );
}

export const PillDot = () => (
  <span aria-hidden className="text-muted-foreground/70">
    ·
  </span>
);
