const MAX_TITLES = 200;

/**
 * The titles of one family of right-panel tabs, by tab. The tab strip reads them synchronously
 * and tabs outlive a reload, so they are kept in localStorage.
 */
export function createTabTitles(storageKey: string) {
  let titles: Map<string, string> | undefined;
  const listeners = new Set<() => void>();

  const load = (): Map<string, string> => {
    if (titles !== undefined) return titles;
    titles = new Map();
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
      if (typeof stored === "object" && stored !== null) {
        for (const [key, title] of Object.entries(stored)) {
          if (typeof title === "string") titles.set(key, title);
        }
      }
    } catch {
      // Unreadable storage only costs the titles: a tab then says its family's name until opened.
    }
    return titles;
  };

  const remember = (key: string, title: string) => {
    const all = load();
    if (all.get(key) === title) return;
    all.delete(key);
    all.set(key, title);
    for (const oldest of all.keys()) {
      if (all.size <= MAX_TITLES) break;
      all.delete(oldest);
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(all)));
    } catch {
      // The titles still hold for this session.
    }
    for (const listener of listeners) listener();
  };

  return {
    read: (key: string) => load().get(key),
    /** Called when a tab's title changes, so an open tab shows the new one. */
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    remember,
    /** Something with a tab that is renamed elsewhere gives its tab the new title. */
    refresh: (items: Iterable<{ readonly key: string; readonly title: string }>) => {
      const all = load();
      for (const item of items) {
        const current = all.get(item.key);
        if (current !== undefined && current !== item.title) remember(item.key, item.title);
      }
    },
  };
}
