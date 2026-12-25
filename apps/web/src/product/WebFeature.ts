import type { ComponentType, ReactNode } from "react";
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2NotificationSource,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import type { NavigateOptions } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import type * as RpcGroup from "effect/rpc/RpcGroup";

const STABLE_ID = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
const ROUTE_PATH = /^\/[a-z0-9][a-z0-9._-]*$/;
const SETTINGS_ROUTE_PATH = /^\/settings\/[a-z0-9][a-z0-9._-]*$/;
// Top-level paths core routes own. A feature route there would never render.
const RESERVED_ROUTE_PATHS = new Set([
  "/connect",
  "/draft",
  "/pair",
  "/projects",
  "/pull-requests",
  "/settings",
  "/usage",
  "/welcome",
]);
// Letters core's right-panel launcher already uses (`RightPanelTabs.tsx`).
const CORE_RIGHT_PANEL_SHORTCUTS = new Set(["B", "T", "F", "D", "P", "L", "M", "A", "S"]);

export interface ExperimentalWebPageModule {
  readonly default: ComponentType;
}

/** A page at a top-level path, inside the app shell. */
export interface ExperimentalWebRouteContribution {
  readonly id: string;
  readonly path: `/${string}`;
  readonly load: () => Promise<ExperimentalWebPageModule>;
}

/** An entry in the sidebar's primary navigation, below the thread header. */
export interface ExperimentalWebNavigationContribution {
  readonly id: string;
  readonly label: string;
  readonly path: `/${string}`;
  readonly order?: number;
  readonly icon?: ComponentType<{ readonly className?: string }>;
  /** Compact status after the label, such as a count. The host owns placement. */
  readonly accessory?: ComponentType;
  /** `footer`: an icon button in the sidebar footer, after Settings, instead of a row. */
  readonly placement?: "footer";
}

/** A section of the settings shell, listed after core's sections. */
export interface ExperimentalWebSettingsPageContribution {
  readonly id: string;
  readonly label: string;
  readonly path: `/settings/${string}`;
  readonly order?: number;
  readonly icon?: ComponentType<{ readonly className?: string }>;
  readonly load: () => Promise<ExperimentalWebPageModule>;
}

export interface ExperimentalWebThreadAccessoryProps {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}

/** What a feature's thread action can do when chosen. */
export interface ExperimentalWebThreadActionContext {
  readonly navigate: (options: NavigateOptions) => Promise<void>;
}

/** An entry a feature adds to a thread's action menu. */
export interface ExperimentalWebThreadAction {
  /** Unique within the feature. */
  readonly id: string;
  readonly label: string;
  /** A context menu icon name, such as "bot"; desktop menus show none. */
  readonly icon?: string;
  /** Makes the entry a submenu; `run` receives the chosen id. */
  readonly choices?: ReadonlyArray<{
    readonly id: string;
    readonly label: string;
    /** The label is `msg()` text to translate, not a name. */
    readonly message?: boolean;
  }>;
  /** Why the action cannot run now, shown greyed out in its submenu instead of choices. */
  readonly unavailableReason?: string;
  readonly run: (context: ExperimentalWebThreadActionContext, choiceId?: string) => void;
}

/** The chat whose composer asks; `threadId` is null to name every recipient, as a chip does. */
export interface ExperimentalWebComposerRecipientContext {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId | null;
}

/** Who a composer message can go to instead of the open chat, such as a bot. */
export interface ExperimentalWebComposerRecipient {
  /** Unique within the feature. */
  readonly id: string;
  /**
   * A message goes to the recipient when it opens with `@` and this name, or holds the recipient
   * picked from the `@` menu.
   */
  readonly name: string;
  /** English, from `msg()`; shown through `useMessages()`. */
  readonly description: string;
  readonly icon?: ComponentType<{ readonly className?: string }>;
  /** The recipient's own chat, which `@` then offers only as the recipient, not as a thread. */
  readonly chatThreadId?: ThreadId;
  /**
   * Sends the text as the person's own message; rejects with the reason it was not sent.
   * `repliesHere` says the answer comes back to the open chat.
   */
  readonly send: (text: string) => Promise<{ readonly repliesHere: boolean }>;
  /** Opens where the message went. */
  readonly open: (context: ExperimentalWebThreadActionContext) => void;
}

/** A feature-rendered timeline card for its own notification kinds, such as bot mentions. */
export interface ExperimentalWebNotificationCardProps {
  readonly environmentId: EnvironmentId;
  readonly notification: Extract<OrchestrationV2TurnItem, { type: "notification" }>;
  readonly createdAt: string;
  readonly timestampFormat: TimestampFormat;
  readonly onOpenThread: (threadId: ThreadId) => void;
  readonly renderMarkdown: (text: string) => ReactNode;
}

export interface ExperimentalWebNotificationCardContribution {
  readonly kinds: ReadonlyArray<OrchestrationV2NotificationSource["kind"]>;
  readonly component: ComponentType<ExperimentalWebNotificationCardProps>;
}

export interface ExperimentalWebThreadRowAccessoryProps extends ExperimentalWebThreadAccessoryProps {
  /** The row's timestamp. Render it when there is nothing to show instead. */
  readonly fallback: ReactNode;
}

export interface ExperimentalWebEmptyChatProps extends ExperimentalWebThreadAccessoryProps {
  /** The host's "No messages yet". Render it for a chat that is not the feature's. */
  readonly fallback: ReactNode;
  /** Sends the chat's first message as the person's own, as its composer would. Absent read-only. */
  readonly onSend?: ((text: string) => void) | undefined;
}

/** A feature's unsent draft as its first message leaves the composer. */
export interface ExperimentalWebDraftThread extends ExperimentalWebThreadAccessoryProps {
  readonly projectId: ProjectId;
  readonly modelSelection: ModelSelection;
  readonly runtimeMode: RuntimeMode;
}

export interface ExperimentalWebArchiveSectionProps {
  /** No thread is archived in the page's scope, so the page shows the section's own empty state. */
  readonly threadsEmpty: boolean;
}

export interface ExperimentalWebRightPanelSurfaceProps {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  /** The thread's project, null while it has none. */
  readonly projectId: ProjectId | null;
}

/**
 * A surface in the right panel beside a thread: an entry in the panel's
 * launcher and "+" menu, and at most one tab per thread.
 */
export interface ExperimentalWebRightPanelSurfaceContribution {
  readonly id: string;
  /** The launcher entry and the tab title. */
  readonly label: string;
  /** One line under the label in Settings, where the entry can be turned off. */
  readonly description?: string;
  /** One letter that opens the surface from the launcher; core's letters are taken. */
  readonly shortcut: string;
  readonly icon: ComponentType<{ readonly className?: string }>;
  readonly load: () => Promise<{
    readonly default: ComponentType<ExperimentalWebRightPanelSurfaceProps>;
  }>;
}

/**
 * A kind of right-panel tab the feature opens itself, one per instance (a task, say): no
 * launcher entry and no shortcut. Its surfaces are `<id>:<instanceId>`.
 */
export interface ExperimentalWebRightPanelTabFamilyContribution {
  readonly id: string;
  /** The tab's title while `title` has none. */
  readonly label: string;
  readonly title: (instanceId: string) => string | undefined;
  /** Called back when a title changes, so an open tab shows the new one. */
  readonly subscribeTitles: (listener: () => void) => () => void;
  readonly icon: ComponentType<{ readonly className?: string }>;
  readonly load: () => Promise<{
    readonly default: ComponentType<
      ExperimentalWebRightPanelSurfaceProps & { readonly instanceId: string }
    >;
  }>;
}

/**
 * Trusted, build-time web feature. Each slot is optional; the host owns
 * placement and layout, the feature owns content.
 */
export interface ExperimentalWebFeatureContribution {
  readonly id: string;
  readonly version: number;
  readonly routes?: ReadonlyArray<ExperimentalWebRouteContribution>;
  readonly navigation?: ReadonlyArray<ExperimentalWebNavigationContribution>;
  readonly settings?: ReadonlyArray<ExperimentalWebSettingsPageContribution>;
  /** Replaces a sidebar thread row's timestamp. */
  readonly threadRowAccessory?: ComponentType<ExperimentalWebThreadRowAccessoryProps>;
  /** Follows the open thread's title in the chat header. */
  readonly chatHeaderAccessory?: ComponentType<ExperimentalWebThreadAccessoryProps>;
  /** Replaces what a chat shows before its first message. */
  readonly emptyChat?: ComponentType<ExperimentalWebEmptyChatProps>;
  /**
   * Unsent drafts the feature opens itself, such as a new bot's chat. They open as an empty chat
   * instead of the new thread page, and the feature's sidebar section lists them, not Threads.
   */
  readonly draftThreads?: {
    readonly owns: (threadId: ThreadId) => boolean;
    /** Creates the draft's thread before its first message; rejecting keeps the draft unsent. */
    readonly create: (draft: ExperimentalWebDraftThread) => Promise<void>;
  };
  /**
   * Entries for a thread's action menu, asked each time it opens. The menu shows at once, so
   * answer from state the feature already holds. Like the menu's other thread changes they
   * need the operate scope.
   */
  readonly threadActions?: (
    thread: ExperimentalWebThreadAccessoryProps,
  ) => ReadonlyArray<ExperimentalWebThreadAction>;
  /**
   * Recipients the open thread's composer offers after `@`, asked as the person types and
   * sends, so answer from state the feature already holds.
   */
  readonly composerRecipients?: (
    context: ExperimentalWebComposerRecipientContext,
  ) => ReadonlyArray<ExperimentalWebComposerRecipient>;
  /**
   * Called while a composer of the environment is mounted, to load and follow what
   * `composerRecipients` answers from; `onChange` asks again. Returns the unsubscribe.
   */
  readonly subscribeComposerRecipients?: (
    environmentId: EnvironmentId,
    onChange: () => void,
  ) => () => void;
  /** Renders timeline cards for the declared notification source kinds. */
  readonly notificationCard?: ExperimentalWebNotificationCardContribution;
  readonly sidebarSection?: ComponentType;
  /**
   * What the feature archives, listed in Settings, Archive above the archived threads. With no
   * thread archived it also draws the page's empty state, since only it knows what else is there.
   */
  readonly archiveSection?: ComponentType<ExperimentalWebArchiveSectionProps>;
  /**
   * Mounted once in the app shell while the primary environment is signed in,
   * next to core's notification coordinators. It shows nothing of its own;
   * use it for toasts and notifications the feature raises from anywhere.
   */
  readonly coordinator?: ComponentType;
  readonly rightPanelSurfaces?: ReadonlyArray<ExperimentalWebRightPanelSurfaceContribution>;
  readonly rightPanelTabFamilies?: ReadonlyArray<ExperimentalWebRightPanelTabFamilyContribution>;
  /** RPC groups the feature's server counterpart adds to the WebSocket transport. */
  readonly rpcGroups?: ReadonlyArray<RpcGroup.Any>;
}

export class WebFeatureInvariantError extends Schema.TaggedError<WebFeatureInvariantError>()(
  "WebFeatureInvariantError",
  {
    code: Schema.Literals([
      "invalid-id",
      "invalid-version",
      "invalid-route",
      "duplicate-feature",
      "duplicate-route",
      "duplicate-navigation",
      "duplicate-settings",
      "invalid-shortcut",
      "duplicate-right-panel-surface",
      "duplicate-rpc-method",
    ]),
    message: Schema.String,
  },
) {}

function assertStableId(value: string, field: string): void {
  if (!STABLE_ID.test(value)) {
    throw new WebFeatureInvariantError({
      code: "invalid-id",
      message: `${field} '${value}' must be a lowercase dot, dash, or underscore separated id.`,
    });
  }
}

function assertLabel(label: string, field: string): void {
  if (label.trim().length === 0) {
    throw new WebFeatureInvariantError({
      code: "invalid-id",
      message: `${field} must have a non-empty label.`,
    });
  }
}

function assertRoutePath(path: string): void {
  if (!ROUTE_PATH.test(path) || RESERVED_ROUTE_PATHS.has(path)) {
    throw new WebFeatureInvariantError({
      code: "invalid-route",
      message: `Web feature route '${path}' must be an unreserved top-level application path.`,
    });
  }
}

function assertSettingsPath(path: string): void {
  if (!SETTINGS_ROUTE_PATH.test(path)) {
    throw new WebFeatureInvariantError({
      code: "invalid-route",
      message: `Web feature settings path '${path}' must be a direct child of /settings.`,
    });
  }
}

function assertShortcut(shortcut: string, field: string): void {
  if (!/^[A-Z]$/.test(shortcut) || CORE_RIGHT_PANEL_SHORTCUTS.has(shortcut)) {
    throw new WebFeatureInvariantError({
      code: "invalid-shortcut",
      message: `${field} shortcut '${shortcut}' must be one uppercase letter core's launcher does not use.`,
    });
  }
}

export function defineExperimentalWebFeature<
  const Feature extends ExperimentalWebFeatureContribution,
>(feature: Feature): Feature {
  assertStableId(feature.id, "Web feature id");
  if (!Number.isSafeInteger(feature.version) || feature.version < 1) {
    throw new WebFeatureInvariantError({
      code: "invalid-version",
      message: `Web feature '${feature.id}' must have a positive safe-integer version.`,
    });
  }
  for (const route of feature.routes ?? []) {
    assertStableId(route.id, `Route id for '${feature.id}'`);
    assertRoutePath(route.path);
  }
  for (const item of feature.navigation ?? []) {
    assertStableId(item.id, `Navigation id for '${feature.id}'`);
    assertRoutePath(item.path);
    assertLabel(item.label, `Navigation '${item.id}'`);
  }
  for (const page of feature.settings ?? []) {
    assertStableId(page.id, `Settings page id for '${feature.id}'`);
    assertSettingsPath(page.path);
    assertLabel(page.label, `Settings page '${page.id}'`);
  }
  for (const surface of feature.rightPanelSurfaces ?? []) {
    assertStableId(surface.id, `Right-panel surface id for '${feature.id}'`);
    assertLabel(surface.label, `Right-panel surface '${surface.id}'`);
    assertShortcut(surface.shortcut, `Right-panel surface '${surface.id}'`);
  }
  for (const family of feature.rightPanelTabFamilies ?? []) {
    assertStableId(family.id, `Right-panel tab family id for '${feature.id}'`);
    assertLabel(family.label, `Right-panel tab family '${family.id}'`);
  }
  return feature;
}
