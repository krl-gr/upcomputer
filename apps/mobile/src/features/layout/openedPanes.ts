/** Web pages share one process on Android, which runs out of memory when many stay loaded. */
const MAX_HEAVY_PANES = 3;

/** `opened` with `active` in it, and without the heavy panes on screen longest ago. */
export function openedPanes(
  opened: ReadonlySet<string>,
  active: string,
  panes: ReadonlyArray<{ readonly key: string; readonly heavy?: boolean }>,
): ReadonlySet<string> {
  const heavy = new Set(panes.flatMap((pane) => (pane.heavy ? [pane.key] : [])));
  if (!heavy.has(active)) return opened.has(active) ? opened : new Set([...opened, active]);
  if ([...opened].findLast((key) => heavy.has(key)) === active) return opened;
  const others = [...opened].filter((key) => key !== active);
  const dropped = new Set(others.filter((key) => heavy.has(key)).slice(0, 1 - MAX_HEAVY_PANES));
  return new Set([...others.filter((key) => !dropped.has(key)), active]);
}
