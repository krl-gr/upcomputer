import {
  createAppErrorReporter,
  createUiClickGate,
  uiClickTarget,
  type UiClickEvent,
} from "@t3tools/client-runtime/ui-analytics";
import type { AppView } from "@t3tools/contracts/server";

import type { WorkspaceTab } from "../layout/workspace/workspace-tabs-state";
import { isDraftThreadRoute } from "../threads/thread-route-state";

/** The workspace list Home shows; desktop's `/` is the chat list too. */
const WORKSPACE_TAB_VIEWS: Readonly<Record<WorkspaceTab, AppView>> = {
  threads: "home",
  tasks: "tasks",
  pullRequests: "pull_requests",
  issues: "issues",
  workflows: "workflows",
  usage: "usage",
  notifications: "notifications",
  more: "more",
};

const ROUTE_VIEWS: Readonly<Record<string, AppView>> = {
  Thread: "threads",
  LinkedThread: "threads",
  LinkedThreadFullscreen: "threads",
  ThreadAgents: "threads",
  ThreadBackgroundWork: "threads",
  ThreadGuestShare: "threads",
  ThreadHandoff: "threads",
  ThreadMcpApp: "threads",
  ThreadQueue: "threads",
  ThreadSettingsSheet: "threads",
  // The thread and new-thread settings sheets push it.
  ThreadSettingsModels: "model_picker",
  BotModel: "model_picker",
  SettingsScheduledTaskModel: "model_picker",
  ThreadTerminal: "thread_terminal",
  ThreadFiles: "thread_files",
  ThreadFile: "thread_files",
  ThreadAttachment: "thread_files",
  ThreadWorkspace: "thread_files",
  ThreadWorkspaceFolder: "thread_files",
  ThreadPullRequests: "thread_git",
  ThreadBrowserPreview: "thread_preview",
  ThreadDevicePreview: "thread_preview",
  ThreadLocalPreview: "thread_preview",
  ThreadInspectorFullscreen: "thread_preview",
  ThreadReview: "thread_review",
  ThreadReviewComment: "thread_review",
  Automation: "automations",
  Workers: "agents",
  Welcome: "onboarding",
  ConnectOnboarding: "onboarding",
  Connections: "connections",
  ConnectionsNew: "connections",
  SettingsUsage: "usage",
  SettingsUsageAccount: "usage",
  // Android's update screen opens from Settings.
  AndroidUpdate: "settings",
};

// Route families, matched by name prefix after the exact names above.
const ROUTE_PREFIX_VIEWS: ReadonlyArray<readonly [string, AppView]> = [
  ["NewTask", "new_thread"],
  ["AddProject", "projects"],
  ["Git", "thread_git"],
  ["PullRequest", "pull_requests"],
  ["Issue", "issues"],
  ["Workflow", "workflows"],
  ["Task", "tasks"],
  ["Bot", "bots"],
  ["Settings", "settings"],
];

export interface AnalyticsRoute {
  readonly name: string;
  readonly params?: object;
}

/**
 * The view a phone screen reports. Only the route's name decides it, never its params, so no
 * thread, task or project id reaches analytics. Home is named by the workspace tab it shows.
 */
export function appViewForRoute(
  route: AnalyticsRoute | undefined,
  workspaceTab: WorkspaceTab,
): AppView {
  if (route === undefined || route.name === "Home") return WORKSPACE_TAB_VIEWS[workspaceTab];
  if (isDraftThreadRoute(route)) return "new_thread";
  const exact = ROUTE_VIEWS[route.name];
  if (exact !== undefined) return exact;
  return ROUTE_PREFIX_VIEWS.find(([prefix]) => route.name.startsWith(prefix))?.[1] ?? "other";
}

interface NavigationStateLike {
  readonly index?: number;
  readonly routes: ReadonlyArray<AnalyticsRoute & { readonly state?: NavigationStateLike }>;
}

/** The route on screen: the focused route of the deepest navigator. */
export function focusedRoute(state: NavigationStateLike | undefined): AnalyticsRoute | undefined {
  let route = state?.routes[state.index ?? state.routes.length - 1];
  while (route?.state !== undefined) {
    const nested: NavigationStateLike = route.state;
    route = nested.routes[nested.index ?? nested.routes.length - 1];
  }
  return route;
}

let currentRoute: AnalyticsRoute | undefined;
let currentWorkspaceTab: WorkspaceTab = "threads";
const viewListeners = new Set<() => void>();

function notifyViewListeners() {
  for (const listener of viewListeners) listener();
}

export function setAnalyticsNavigationState(state: NavigationStateLike | undefined): void {
  currentRoute = focusedRoute(state);
  notifyViewListeners();
}

export function setAnalyticsWorkspaceTab(tab: WorkspaceTab): void {
  if (tab === currentWorkspaceTab) return;
  currentWorkspaceTab = tab;
  notifyViewListeners();
}

export function currentAnalyticsView(): AppView {
  return appViewForRoute(currentRoute, currentWorkspaceTab);
}

export function subscribeAnalyticsView(listener: () => void): () => void {
  viewListeners.add(listener);
  return () => viewListeners.delete(listener);
}

/**
 * Builds `ui.click` events for taps on shared controls. Only the role and a track name written
 * in our code are sent, never a label: on the phone, labels are thread, task and project names.
 */
export function createUiTapReporter(options: {
  readonly view: () => AppView;
  readonly now?: () => number;
}) {
  // Read on every tap, never captured, so a test's fake clock reaches the shared reporter.
  const admit = createUiClickGate(options.now ?? (() => Date.now()));
  let send: ((event: UiClickEvent) => void) | null = null;
  return {
    report(role: UiClickEvent["role"], track: string | undefined) {
      // Nothing is held while no computer is connected.
      if (send === null) return;
      const click: UiClickEvent = {
        event: "ui.click",
        view: options.view(),
        role,
        target: uiClickTarget(track),
      };
      if (admit(click)) send(click);
    },
    setSender(next: ((event: UiClickEvent) => void) | null) {
      send = next;
    },
  };
}

export const uiTapReporter = createUiTapReporter({ view: currentAnalyticsView });

/**
 * Wraps a shared control's press handler so the tap is counted before it runs. A `null` track
 * counts nothing: the control's parent counts the tap, as a long-press `Menu` does for its trigger.
 */
export function trackedPress<Args extends unknown[]>(
  role: UiClickEvent["role"],
  track: string | null | undefined,
  onPress: (...args: Args) => void,
): (...args: Args) => void;
export function trackedPress<Args extends unknown[]>(
  role: UiClickEvent["role"],
  track: string | null | undefined,
  onPress: ((...args: Args) => void) | undefined,
): ((...args: Args) => void) | undefined;
export function trackedPress<Args extends unknown[]>(
  role: UiClickEvent["role"],
  track: string | null | undefined,
  onPress: ((...args: Args) => void) | undefined,
): ((...args: Args) => void) | undefined {
  if (onPress === undefined || track === null) return onPress;
  return (...args) => {
    uiTapReporter.report(role, track);
    onPress(...args);
  };
}

/** A workspace tab's track name, such as `tab.pull_requests`. */
export function workspaceTabTrack(tab: WorkspaceTab): string {
  return `tab.${WORKSPACE_TAB_VIEWS[tab]}`;
}

export const appErrorReporter = createAppErrorReporter();

export interface ErrorUtilsLike {
  readonly getGlobalHandler: () => (error: unknown, isFatal?: boolean) => void;
  readonly setGlobalHandler: (handler: (error: unknown, isFatal?: boolean) => void) => void;
}

/** Reports uncaught JS errors, then hands them to the handler installed before (crash reporting). */
export function installUncaughtErrorTelemetry(
  errorUtils: ErrorUtilsLike | undefined,
  reporter: Pick<typeof appErrorReporter, "report"> = appErrorReporter,
): void {
  if (errorUtils === undefined) return;
  const previous = errorUtils.getGlobalHandler();
  errorUtils.setGlobalHandler((error, isFatal) => {
    try {
      reporter.report(error, "uncaught");
    } catch {
      // Telemetry must never turn one crash into another.
    }
    previous(error, isFatal);
  });
}
