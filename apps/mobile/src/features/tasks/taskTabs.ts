import { createContext } from "react";

/** A task to open as a tab: the Task route's params. */
export interface TaskTabTarget {
  readonly environmentId: string;
  readonly taskId: string;
  readonly title?: string;
}

/**
 * Set where tasks open as tabs of their own, as in the desktop's side panel: "Open all" on a
 * status group opens the group's tasks as tabs behind the list.
 */
export const TaskTabsContext = createContext<{
  readonly openBehind: (tasks: ReadonlyArray<TaskTabTarget>) => void;
} | null>(null);

/**
 * Set inside a task's own tab. The tab shows the task's title, so the page has no bar: its
 * actions sit at the end of Details, and it reports the title for the tab.
 */
export const TaskTabContext = createContext<{
  readonly onTitle: (title: string) => void;
} | null>(null);
