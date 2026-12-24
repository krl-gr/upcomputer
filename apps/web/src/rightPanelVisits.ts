interface PanelTabs {
  readonly activeSurfaceId: string | null;
  readonly surfaces: ReadonlyArray<{ readonly id: string }>;
}

// The tabs each panel state's panel has shown, oldest first, each once. Kept beside the immutable
// state rather than in it, so it is never saved: a panel loaded at start has no history yet.
const visitsByPanel = new WeakMap<PanelTabs, readonly string[]>();

/** Hands `current`'s visits on to `next`, which shows its tab as a visit when it changed. */
export function carryRightPanelVisits(current: PanelTabs, next: PanelTabs): void {
  if (next === current) return;
  const open = new Set(next.surfaces.map((surface) => surface.id));
  let visits = (visitsByPanel.get(current) ?? []).filter((id) => open.has(id));
  // A tab opened behind the one on screen is no visit.
  if (next.activeSurfaceId !== null && next.activeSurfaceId !== current.activeSurfaceId) {
    for (const id of [current.activeSurfaceId, next.activeSurfaceId]) {
      if (id !== null && open.has(id)) visits = [...visits.filter((visit) => visit !== id), id];
    }
  }
  if (visits.length > 0) visitsByPanel.set(next, visits);
}

/**
 * Closing the tab on screen shows the latest tab shown before it that is still open. With none
 * known, `next` keeps the tab its close picked.
 */
export function showPreviousRightPanelTab<T extends PanelTabs>(current: T, next: T): T {
  const closed = current.activeSurfaceId;
  if (closed === null || next.surfaces.some((surface) => surface.id === closed)) return next;
  const open = new Set(next.surfaces.map((surface) => surface.id));
  const previous = visitsByPanel.get(current)?.findLast((id) => id !== closed && open.has(id));
  return previous === undefined || previous === next.activeSurfaceId
    ? next
    : { ...next, activeSurfaceId: previous };
}
