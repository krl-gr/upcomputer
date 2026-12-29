import { ARTIFACT_TAB_FAMILY } from "@t3tools/tasks-client/artifacts/artifactKeys";
import type { SavedTab } from "./savedSidePanelTabs";

/** The views the desktop's right panel offers beside a chat that the phone opens in a tab. */
const SIDE_PANEL_SURFACES = [
  "browser",
  "terminal",
  "files",
  "diff",
  "tasks",
  "planner",
  "artifacts",
  "limits",
  "linkedItems",
  "sideChat",
] as const;
export type SidePanelSurface = (typeof SIDE_PANEL_SURFACES)[number];

/** The desktop's tab family of a task's own tab: its tabs are `tasks.task:<environment>:<task>`. */
const TASK_TAB_FAMILY = "tasks.task";

/**
 * One tab per view, so a view's id is its tab's; a task's or an artifact's own tab is named
 * after it.
 */
export type SidePanelTabId =
  | SidePanelSurface
  | `${typeof TASK_TAB_FAMILY | typeof ARTIFACT_TAB_FAMILY}:${string}`;

export interface SidePanelTab {
  readonly id: SidePanelTabId;
  /** The shell a Terminal tab shows; none means the chat's running one. */
  readonly terminalId?: string;
  /** The task a task's own tab shows. */
  readonly task?: SidePanelTask;
  /** The artifact an artifact's own tab shows. */
  readonly artifact?: SidePanelArtifact;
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

/** The Artifact route's params. */
export interface SidePanelArtifact {
  readonly environmentId: string;
  readonly artifactId: string;
  readonly title?: string;
}

/** The chat a phone bot chat's panel lies over, as a place the person can come from. */
export const SIDE_PANEL_CHAT = "chat";

export type SidePanelVisit = SidePanelTabId | typeof SIDE_PANEL_CHAT;

export interface SidePanelState {
  readonly tabs: ReadonlyArray<SidePanelTab>;
  /** The tab on screen; null is the new tab, which lists the views. */
  readonly active: SidePanelTabId | null;
  /**
   * Where the person has been, oldest first, each place once. Back and closing the tab on screen
   * go to the latest of them that is still there. Tabs opened behind it are not visits.
   */
  readonly visited: ReadonlyArray<SidePanelVisit>;
}

export function taskTabId(task: Pick<SidePanelTask, "environmentId" | "taskId">): SidePanelTabId {
  return `${TASK_TAB_FAMILY}:${task.environmentId}:${task.taskId}`;
}

export function artifactTabId(
  artifact: Pick<SidePanelArtifact, "environmentId" | "artifactId">,
): SidePanelTabId {
  return `${ARTIFACT_TAB_FAMILY}:${artifact.environmentId}:${artifact.artifactId}`;
}

/** A view's tab, as opposed to a task's or an artifact's own. */
export function isSurfaceTabId(id: SidePanelTabId): id is SidePanelSurface {
  return !id.startsWith(`${TASK_TAB_FAMILY}:`) && !id.startsWith(`${ARTIFACT_TAB_FAMILY}:`);
}

export const EMPTY_SIDE_PANEL: SidePanelState = { tabs: [], active: null, visited: [] };

function visit(
  visited: ReadonlyArray<SidePanelVisit>,
  ...places: ReadonlyArray<SidePanelVisit>
): ReadonlyArray<SidePanelVisit> {
  if (places.every((place, index) => visited.at(index - places.length) === place)) return visited;
  return [...visited.filter((place) => !places.includes(place)), ...places];
}

/**
 * The tab a panel draws. A chat's saved tabs start with none on screen, since a phone opens on the
 * messages; the open column beside a chat (`beside`) shows its first one instead of nothing.
 */
export function shownSidePanelTab(state: SidePanelState, beside: boolean): SidePanelTab | null {
  const active = state.tabs.find((tab) => tab.id === state.active);
  return active ?? (beside ? state.tabs[0] : undefined) ?? null;
}

/**
 * Records the tab the column shows by itself as the one on screen, so moving another tab in front
 * of it does not switch the view, and a check for deleted tasks knows it is being looked at.
 */
export function settleSidePanelBeside(state: SidePanelState): SidePanelState {
  const shown = shownSidePanelTab(state, true);
  return shown === null || shown.id === state.active ? state : showSidePanelTab(state, shown.id);
}

/** Shows a tab that is open. */
export function showSidePanelTab(state: SidePanelState, id: SidePanelTabId): SidePanelState {
  return { ...state, active: id, visited: visit(state.visited, id) };
}

/** A bot chat's panel opens over the chat: the person comes from the chat to the tab on screen. */
export function showSidePanelOverChat(state: SidePanelState): SidePanelState {
  if (state.active === null) return state;
  const visited = visit(state.visited, SIDE_PANEL_CHAT, state.active);
  return visited === state.visited ? state : { ...state, visited };
}

/**
 * Back from the tab on screen to the place the person came from. The tab stays open but is no
 * longer a visit, so two tabs never lead back to each other. Back on the chat, the panel keeps
 * the tab it showed last.
 */
export function goBackInSidePanel(state: SidePanelState): SidePanelState {
  const visited = state.visited.filter((place) => place !== state.active);
  const previous = visited.at(-1) ?? SIDE_PANEL_CHAT;
  return previous === SIDE_PANEL_CHAT
    ? { ...state, visited: visit(visited, SIDE_PANEL_CHAT) }
    : { ...state, active: previous, visited };
}

/** Whether the person is back on the chat, as after leaving a tab they came to from it. */
export function isSidePanelBackOnChat(state: SidePanelState): boolean {
  return state.visited.at(-1) === SIDE_PANEL_CHAT;
}

/** Opens a view in a tab, or shows its tab when it is already open. */
export function openSidePanelSurface(
  state: SidePanelState,
  surface: SidePanelSurface,
): SidePanelState {
  if (state.tabs.some((tab) => tab.id === surface)) return showSidePanelTab(state, surface);
  return showSidePanelTab({ ...state, tabs: [...state.tabs, { id: surface }] }, surface);
}

/**
 * Closes a tab. Closing the one on screen shows the tab the person was on before it, or, with
 * none known, its right neighbour, else its left one.
 */
export function closeSidePanelTab(state: SidePanelState, id: SidePanelTabId): SidePanelState {
  const index = state.tabs.findIndex((tab) => tab.id === id);
  if (index === -1) return state;
  const tabs = state.tabs.filter((tab) => tab.id !== id);
  const visited = state.visited.filter((place) => place !== id);
  if (state.active !== id) return { tabs, active: state.active, visited };
  const previous = visited.findLast((place) => tabs.some((tab) => tab.id === place));
  return {
    tabs,
    active: (tabs.find((tab) => tab.id === previous) ?? tabs[index] ?? tabs[index - 1])?.id ?? null,
    visited,
  };
}

/** Closes every other tab, and shows this one if one of them was on screen. */
export function closeOtherSidePanelTabs(state: SidePanelState, id: SidePanelTabId): SidePanelState {
  const kept = state.tabs.filter((tab) => tab.id === id);
  if (kept.length === 0 || kept.length === state.tabs.length) return state;
  return {
    tabs: kept,
    active: state.active === null ? null : id,
    visited: state.visited.filter((place) => place === id || place === SIDE_PANEL_CHAT),
  };
}

export function setSidePanelTerminal(state: SidePanelState, terminalId: string): SidePanelState {
  return {
    ...state,
    tabs: state.tabs.map((tab) => (tab.id === "terminal" ? { ...tab, terminalId } : tab)),
  };
}

/** Opens a task as a tab of its own and shows it, from the Tasks list when it is the `opener`. */
export function openSidePanelTaskTab(
  state: SidePanelState,
  task: SidePanelTask,
  opener?: SidePanelTabId,
): SidePanelState {
  return openOwnTab(state, { id: taskTabId(task), task }, opener);
}

/** Opens an artifact as a tab of its own, as a task opens. */
export function openSidePanelArtifactTab(
  state: SidePanelState,
  artifact: SidePanelArtifact,
  opener?: SidePanelTabId,
): SidePanelState {
  return openOwnTab(state, { id: artifactTabId(artifact), artifact }, opener);
}

/**
 * Something that has a tab keeps it, in its place. Opened from a list (`opener`), a new tab goes
 * after the list's and the tabs already opened from it, so they stay in the order they were
 * opened; otherwise at the end.
 */
function openOwnTab(
  state: SidePanelState,
  own: SidePanelTab,
  opener: SidePanelTabId | undefined,
): SidePanelState {
  const { id } = own;
  const visited = visit(state.visited, id);
  if (state.tabs.some((tab) => tab.id === id))
    return {
      tabs: state.tabs.map((tab) => {
        if (tab.id !== id) return tab;
        // A link may not know the artifact's title; the tab keeps the one it has.
        const artifact = own.artifact && { ...tab.artifact, ...own.artifact };
        return { ...tab, ...own, ...(artifact ? { artifact } : {}) };
      }),
      active: id,
      visited,
    };
  const openerIndex = opener === undefined ? -1 : state.tabs.findIndex((tab) => tab.id === opener);
  if (openerIndex === -1) return { tabs: [...state.tabs, own], active: id, visited };
  let at = openerIndex + 1;
  while (state.tabs[at]?.opener === opener) at += 1;
  return {
    tabs: [...state.tabs.slice(0, at), { ...own, opener }, ...state.tabs.slice(at)],
    active: id,
    visited,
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
  return opened.tabs === state.tabs ? state : { ...state, tabs: opened.tabs };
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

/**
 * An artifact's tab follows its title, and the computer it turned out to be on: one opened from a
 * link starts at the link's own. If the artifact has a tab there already, that one stays instead.
 */
export function setSidePanelTabArtifact(
  state: SidePanelState,
  id: SidePanelTabId,
  artifact: SidePanelArtifact & { readonly title: string },
): SidePanelState {
  const next = artifactTabId(artifact);
  if (next === id) return setSidePanelTabTitle(state, id, artifact.title);
  if (!state.tabs.some((tab) => tab.id === id)) return state;
  const shown = state.tabs.some((tab) => tab.id === next) ? next : id;
  const moved = <Id extends SidePanelVisit>(place: Id) => (place === id ? next : place);
  return {
    tabs: state.tabs
      .filter((tab) => tab.id !== id || shown === id)
      .map((tab) => ({
        ...tab,
        ...(tab.id === shown ? { id: next, artifact } : {}),
        ...(tab.opener ? { opener: moved(tab.opener) } : {}),
      })),
    active: state.active && moved(state.active),
    visited: state.visited.filter((place) => place !== next).map(moved),
  };
}

/** A task's or an artifact's tab follows its title once it loads, or is renamed. */
export function setSidePanelTabTitle(
  state: SidePanelState,
  id: SidePanelTabId,
  title: string,
): SidePanelState {
  const tab = state.tabs.find((candidate) => candidate.id === id);
  const own = tab?.task ?? tab?.artifact;
  if (!tab || !own || own.title === title) return state;
  const titled: SidePanelTab = {
    ...tab,
    ...(tab.task ? { task: { ...tab.task, title } } : {}),
    ...(tab.artifact ? { artifact: { ...tab.artifact, title } } : {}),
  };
  return {
    ...state,
    tabs: state.tabs.map((candidate) => (candidate === tab ? titled : candidate)),
  };
}

/**
 * The tabs a chat had when the app last ran, in their order, minus views this version does not
 * have. None is on screen, so none loads before the person opens it.
 */
function restoredSidePanel(saved: ReadonlyArray<SavedTab>): SidePanelState {
  const tabs = saved.flatMap(({ id, opener, task, artifact }): SidePanelTab[] => {
    const from = opener === undefined ? {} : { opener: opener as SidePanelTabId };
    if (task) return [{ ...from, id: taskTabId(task), task }];
    if (artifact) return [{ ...from, id: artifactTabId(artifact), artifact }];
    const surface = SIDE_PANEL_SURFACES.find((candidate) => candidate === id);
    return surface ? [{ ...from, id: surface }] : [];
  });
  return tabs.length === 0 ? EMPTY_SIDE_PANEL : { ...EMPTY_SIDE_PANEL, tabs };
}

/** Each chat's tabs, so the side panel button reopens the last one; `saved` is what it starts with. */
export function createSidePanels(saved: (threadKey: string) => ReadonlyArray<SavedTab>) {
  const panels = new Map<string, SidePanelState>();
  const listeners = new Set<() => void>();
  const read = (threadKey: string): SidePanelState => {
    let panel = panels.get(threadKey);
    if (panel === undefined) {
      panel = restoredSidePanel(saved(threadKey));
      panels.set(threadKey, panel);
    }
    return panel;
  };
  return {
    read,
    update: (threadKey: string, change: (state: SidePanelState) => SidePanelState) => {
      const next = change(read(threadKey));
      if (next === read(threadKey)) return;
      panels.set(threadKey, next);
      for (const listener of listeners) listener();
    },
    /** Drops a removed computer's chats, and the tabs other chats have of its tasks and artifacts. */
    forget: (environmentId: string) => {
      for (const [threadKey, panel] of panels) {
        if (threadKey.startsWith(`${environmentId}:`)) {
          panels.delete(threadKey);
          continue;
        }
        const gone = panel.tabs.filter(
          (tab) => (tab.task ?? tab.artifact)?.environmentId === environmentId,
        );
        panels.set(
          threadKey,
          gone.reduce((state, tab) => closeSidePanelTab(state, tab.id), panel),
        );
      }
      for (const listener of listeners) listener();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
