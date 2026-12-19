// The title each task's side-panel tab shows, by task key. The tab strip reads it
// synchronously and tabs outlive a reload, so the titles are kept in localStorage.
const STORAGE_KEY = "upcomputer:task-tab-titles:v1";
const MAX_TITLES = 200;

/** The right-panel tab family of a task's own tab; its surfaces are `tasks.task:<taskKey>`. */
export const TASK_TAB_FAMILY = "tasks.task";

let titles: Map<string, string> | undefined;
const listeners = new Set<() => void>();

function loadTitles(): Map<string, string> {
  if (titles !== undefined) return titles;
  titles = new Map();
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    if (typeof stored === "object" && stored !== null) {
      for (const [key, title] of Object.entries(stored)) {
        if (typeof title === "string") titles.set(key, title);
      }
    }
  } catch {
    // Unreadable storage only costs the titles: a tab then says "Task" until it is opened.
  }
  return titles;
}

export const taskTabTitle = (taskKey: string) => loadTitles().get(taskKey);

/** Called when a tab's title changes, so an open tab follows a renamed task. */
export function subscribeTaskTabTitles(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function rememberTaskTabTitle(taskKey: string, title: string) {
  const all = loadTitles();
  if (all.get(taskKey) === title) return;
  all.delete(taskKey);
  all.set(taskKey, title);
  for (const oldest of all.keys()) {
    if (all.size <= MAX_TITLES) break;
    all.delete(oldest);
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(all)));
  } catch {
    // The titles still hold for this session.
  }
  for (const listener of listeners) listener();
}

/** A task with a tab that is renamed elsewhere gives its tab the new title. */
export function refreshTaskTabTitles(
  tasks: Iterable<{ readonly key: string; readonly title: string }>,
) {
  const all = loadTitles();
  for (const task of tasks) {
    const current = all.get(task.key);
    if (current !== undefined && current !== task.title) rememberTaskTabTitle(task.key, task.title);
  }
}
