import { useSyncExternalStore } from "react";

/** The views the desktop's right panel offers beside a chat that the phone opens in a tab. */
export type SidePanelSurface =
  | "browser"
  | "terminal"
  | "files"
  | "diff"
  | "tasks"
  | "planner"
  | "limits"
  | "linkedItems"
  | "sideChat";

/** The desktop's tab family of a task's own tab: its tabs are `tasks.task:<environment>:<task>`. */
const TASK_TAB_FAMILY = "tasks.task";

/** One tab per view, so a view's id is its tab's; a task's own tab is named after the task. */
export type SidePanelTabId = SidePanelSurface | `${typeof TASK_TAB_FAMILY}:${string}`;

export interface SidePanelTab {
  readonly id: SidePanelTabId;
  /** The shell a Terminal tab shows; none means the chat's running one. */
  readonly terminalId?: string;
  /** The task a task's own tab shows. */
  readonly task?: SidePanelTask;
  /** The tab this one was opened from, which it was placed after, as a browser does. */
  readonly opener?: SidePanelTabId;
}

/** The Task route's params. */
export interface SidePanelTask {
  readonly environmentId: string;
  readonly taskId: string;
  readonly title?: string;
  readonly runStatus?: string;
}

export interface SidePanelState {
  readonly tabs: ReadonlyArray<SidePanelTab>;
  /** The tab on screen; null is the new tab, which lists the views. */
  readonly active: SidePanelTabId | null;
}

export function taskTabId(task: Pick<SidePanelTask, "environmentId" | "taskId">): SidePanelTabId {
  return `${TASK_TAB_FAMILY}:${task.environmentId}:${task.taskId}`;
}

/** A view's tab, as opposed to a task's own. */
export function isSurfaceTabId(id: SidePanelTabId): id is SidePanelSurface {
  return !id.startsWith(`${TASK_TAB_FAMILY}:`);
}

export const EMPTY_SIDE_PANEL: SidePanelState = { tabs: [], active: null };

/** Opens a view in a tab, or shows its tab when it is already open. */
export function openSidePanelSurface(
  state: SidePanelState,
  surface: SidePanelSurface,
): SidePanelState {
  if (state.tabs.some((tab) => tab.id === surface)) return { ...state, active: surface };
  return { tabs: [...state.tabs, { id: surface }], active: surface };
}

/** Closes a tab. Closing the one on screen shows its right neighbour, else its left one. */
export function closeSidePanelTab(state: SidePanelState, id: SidePanelTabId): SidePanelState {
  const index = state.tabs.findIndex((tab) => tab.id === id);
  if (index === -1) return state;
  const tabs = state.tabs.filter((tab) => tab.id !== id);
  if (state.active !== id) return { tabs, active: state.active };
  return { tabs, active: (tabs[index] ?? tabs[index - 1])?.id ?? null };
}

export function setSidePanelTerminal(state: SidePanelState, terminalId: string): SidePanelState {
  return {
    ...state,
    tabs: state.tabs.map((tab) => (tab.id === "terminal" ? { ...tab, terminalId } : tab)),
  };
}

/**
 * Opens a task as a tab of its own and shows it. A task that has a tab keeps it, in its place.
 * Opened from the Tasks list (`opener`), it goes after that tab and the tabs already opened from
 * it, so they stay in the order they were opened; otherwise at the end.
 */
export function openSidePanelTaskTab(
  state: SidePanelState,
  task: SidePanelTask,
  opener?: SidePanelTabId,
): SidePanelState {
  const id = taskTabId(task);
  if (state.tabs.some((tab) => tab.id === id))
    return {
      tabs: state.tabs.map((tab) => (tab.id === id ? { ...tab, task } : tab)),
      active: id,
    };
  const openerIndex = opener === undefined ? -1 : state.tabs.findIndex((tab) => tab.id === opener);
  if (openerIndex === -1) return { tabs: [...state.tabs, { id, task }], active: id };
  let at = openerIndex + 1;
  while (state.tabs[at]?.opener === opener) at += 1;
  return {
    tabs: [...state.tabs.slice(0, at), { id, task, opener }, ...state.tabs.slice(at)],
    active: id,
  };
}

/** Opens each task as a tab of its own, behind the tab on screen. */
export function openSidePanelTaskTabsBehind(
  state: SidePanelState,
  tasks: ReadonlyArray<SidePanelTask>,
  opener?: SidePanelTabId,
): SidePanelState {
  const opened = tasks.reduce(
    (current: SidePanelState, task) => openSidePanelTaskTab(current, task, opener),
    state,
  );
  return opened.tabs === state.tabs ? state : { tabs: opened.tabs, active: state.active };
}

/** Moves a tab to `index` among the tabs, as dragged in the row under a bot chat's composer. */
export function moveSidePanelTab(
  state: SidePanelState,
  id: SidePanelTabId,
  index: number,
): SidePanelState {
  const from = state.tabs.findIndex((tab) => tab.id === id);
  const to = Math.max(0, Math.min(index, state.tabs.length - 1));
  if (from === -1 || from === to) return state;
  const tabs = state.tabs.filter((tab) => tab.id !== id);
  tabs.splice(to, 0, state.tabs[from]!);
  return { ...state, tabs };
}

/** A task's tab follows the task's title once it loads, or is renamed. */
export function setSidePanelTaskTitle(
  state: SidePanelState,
  id: SidePanelTabId,
  title: string,
): SidePanelState {
  const tab = state.tabs.find((candidate) => candidate.id === id);
  const task = tab?.task;
  if (!task || task.title === title) return state;
  return {
    ...state,
    tabs: state.tabs.map((candidate) =>
      candidate === tab ? { ...candidate, task: { ...task, title } } : candidate,
    ),
  };
}

// Tabs live for the app's session, per chat, so the side panel button reopens the last one.
const panels = new Map<string, SidePanelState>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function readSidePanel(threadKey: string): SidePanelState {
  return panels.get(threadKey) ?? EMPTY_SIDE_PANEL;
}

export function updateSidePanel(
  threadKey: string,
  update: (state: SidePanelState) => SidePanelState,
) {
  const next = update(readSidePanel(threadKey));
  if (next === readSidePanel(threadKey)) return;
  panels.set(threadKey, next);
  for (const listener of listeners) listener();
}

export function useSidePanel(threadKey: string): SidePanelState {
  const read = () => readSidePanel(threadKey);
  return useSyncExternalStore(subscribe, read, read);
}
