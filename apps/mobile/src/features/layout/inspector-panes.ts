import { useEffect, useState, type ReactNode } from "react";

export interface InspectorPane {
  readonly key: string;
  readonly render: () => ReactNode;
  /** Opening one of these panes soon mounts the others too, so switching between them is instant. */
  readonly prewarm?: boolean;
  /** Holds a web page: only the last few of these on screen stay mounted. */
  readonly heavy?: boolean;
}

/** What a route shows in the workspace's inspector: its panes and the one on screen. */
export interface InspectorContent {
  readonly panes: ReadonlyArray<InspectorPane>;
  readonly active: string;
  /** A failed pane renders again when one of these changes. */
  readonly resetKeys?: ReadonlyArray<unknown>;
}

const PREWARM_DELAY_MS = 350;

/** Web pages share one process on Android, which runs out of memory when many stay loaded. */
const MAX_HEAVY_PANES = 3;

/** `opened` with `active` in it, and without the heavy panes on screen longest ago. */
export function openedPanes(
  opened: ReadonlySet<string>,
  active: string,
  panes: ReadonlyArray<InspectorPane>,
): ReadonlySet<string> {
  const heavy = new Set(panes.flatMap((pane) => (pane.heavy ? [pane.key] : [])));
  if (!heavy.has(active)) return opened.has(active) ? opened : new Set([...opened, active]);
  if ([...opened].findLast((key) => heavy.has(key)) === active) return opened;
  const others = [...opened].filter((key) => key !== active);
  const dropped = new Set(others.filter((key) => heavy.has(key)).slice(0, 1 - MAX_HEAVY_PANES));
  return new Set([...others.filter((key) => !dropped.has(key)), active]);
}

/**
 * The panes to keep mounted: every pane opened since the inspector appeared, plus prewarmed ones,
 * minus heavy ones left a while ago. A mounted pane keeps its state and scroll position while
 * another is on screen.
 */
export function useMountedInspectorPanes(content: InspectorContent | undefined) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const active = content?.active;
  const prewarms = content?.panes.filter((pane) => pane.prewarm) ?? [];
  const prewarmSignature = prewarms.some((pane) => pane.key === active)
    ? prewarms.map((pane) => pane.key).join("\n")
    : "";

  if (content !== undefined) {
    const next = openedPanes(opened, content.active, content.panes);
    if (next !== opened) setOpened(next);
  }

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- prewarms the other panes on a timer after one opens
  useEffect(() => {
    if (prewarmSignature === "") return;
    const timeout = setTimeout(() => {
      setOpened((current) => {
        const keys = prewarmSignature.split("\n");
        return keys.every((key) => current.has(key)) ? current : new Set([...current, ...keys]);
      });
    }, PREWARM_DELAY_MS);
    return () => clearTimeout(timeout);
  }, [prewarmSignature]);

  return content?.panes.filter((pane) => opened.has(pane.key)) ?? [];
}
