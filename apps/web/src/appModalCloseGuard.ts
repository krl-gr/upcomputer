/** Asks whether the open Settings or Usage window may close; false keeps it open. */
type AppModalCloseGuard = () => Promise<boolean>;

let guard: AppModalCloseGuard | null = null;

/**
 * Asks `next` before the window closes. A page needs it beside its navigation blocker: the window
 * leaves the screen, and the page with it, before the route changes.
 */
export function guardAppModalClose(next: AppModalCloseGuard): () => void {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}

export const appModalCloseGuard = (): AppModalCloseGuard | null => guard;
