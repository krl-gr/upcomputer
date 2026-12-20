import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import type { MenuAction } from "@react-native-menu/menu";
import { useSyncExternalStore, type ReactNode } from "react";
import { Platform } from "react-native";

import { COMPOSER_BOTTOM_GUTTER } from "../../../components/ComposerSurface";
import type { UpIconName } from "../../../components/up-icons/UpIcon";
import { useDeviceType } from "../../../native/native-layout-metrics";
import { useAdaptiveWorkspaceLayout } from "../../layout/adaptive-workspace-context";
import { useThreadBot } from "../botsData";

/** The row of tabs under the composer, as roomy as the composer above it. */
export const BOT_CHAT_BAR_HEIGHT = 52;
/**
 * The gap between a phone bot chat's bottom controls: the capsule over the composer, the
 * composer, the bar's buttons and the home indicator or gesture handle. The gap between the side
 * panel's tabs.
 */
export const BOT_CHAT_GAP = 8;
/**
 * The bar sits this far into the bottom safe area, as far as leaves the gap above the home
 * indicator (its top 13pt up in the iPhone's 34pt inset) or Android's gesture handle (10 to 14dp
 * up in a 24dp inset).
 */
export const BOT_CHAT_BAR_DROP = Platform.OS === "android" ? 2 : 13;
/** The room the composer leaves for the bar, on top of its usual bottom inset and gutter. */
export const BOT_CHAT_BAR_INSET =
  BOT_CHAT_BAR_HEIGHT - BOT_CHAT_BAR_DROP + BOT_CHAT_GAP - COMPOSER_BOTTOM_GUTTER;
/** Android's row for the bot pill under the status bar, which iOS's navigation bar lays out. */
export const BOT_CHAT_TOP_BAR_HEIGHT = 64;
/** Android's floating controls at the top: Back, the bot pill and the chat's menu. */
export const BOT_CHAT_TOP_CONTROL_HEIGHT = 48;

/** One of the side panel's tabs in the row under the composer, after the chat's own. */
export interface BotChatTab {
  readonly id: string;
  readonly title: string;
  readonly icon: UpIconName;
  /** A task's own tab, which shows its title beside the icon. */
  readonly task: boolean;
}

/** A row of the menu above the composer. */
export interface BotChatMenuRow {
  readonly id: string;
  readonly title: string;
  readonly icon: UpIconName;
  readonly disabled?: boolean;
  /** Why a disabled row can't be picked. */
  readonly hint?: string;
  readonly onPress?: () => void;
  /** A row that opens a menu of its own, such as the Tasks filter. */
  readonly menu?: {
    readonly actions: MenuAction[];
    readonly onAction: (id: string) => void;
  };
}

/** What the side panel tells the row under the composer: its tabs and what each can do. */
export interface BotChatTabs {
  readonly tabs: ReadonlyArray<BotChatTab>;
  /** The panel's tab on screen while the panel is open. */
  readonly active: string | null;
  /** The views "+" adds. */
  readonly addRows: ReadonlyArray<BotChatMenuRow>;
  readonly onAdd: (id: string) => void;
  readonly onSelect: (id: string) => void;
  readonly onClose: (id: string) => void;
}

/** "+"'s menu, or the menu of the tab with this id, open above the composer. */
export type BotChatMenu = { readonly kind: "add" } | { readonly kind: "tab"; readonly id: string };

// Whether a bot chat shows its side panel, by chat. Leaving the chat resets it to the chat.
const openPanels = new Set<string>();
const tabRows = new Map<string, BotChatTabs>();
// A tab's own rows in its menu before Close, such as New task and Filter, by chat and tab.
const tabActions = new Map<string, ReadonlyArray<BotChatMenuRow>>();
const menus = new Map<string, BotChatMenu>();
// The chat route's side panel, which only the route can build, for the layer inside the screen.
const panelSources = new Map<string, () => ReactNode>();
// Set by the bar's Back while the panel guards removal, so that Back leaves instead of closing.
const leaving = new Set<string>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify() {
  for (const listener of listeners) listener();
}

export function botChatKey(environmentId: EnvironmentId | string, threadId: ThreadId | string) {
  return `${environmentId}:${threadId}`;
}

export function setBotChatPanelOpen(threadKey: string, open: boolean) {
  if (openPanels.has(threadKey) === open) return;
  if (open) openPanels.add(threadKey);
  else openPanels.delete(threadKey);
  notify();
}

export function readBotChatPanelOpen(threadKey: string) {
  return openPanels.has(threadKey);
}

export function useBotChatPanelOpen(threadKey: string) {
  const read = () => openPanels.has(threadKey);
  return useSyncExternalStore(subscribe, read, read);
}

export function publishBotChatPanel(threadKey: string, render: (() => ReactNode) | null) {
  if ((panelSources.get(threadKey) ?? null) === render) return;
  if (render === null) panelSources.delete(threadKey);
  else panelSources.set(threadKey, render);
  notify();
}

export function useBotChatPanelSource(threadKey: string) {
  const read = () => panelSources.get(threadKey) ?? null;
  return useSyncExternalStore(subscribe, read, read);
}

export function publishBotChatTabs(threadKey: string, tabs: BotChatTabs | null) {
  if ((tabRows.get(threadKey) ?? null) === tabs) return;
  if (tabs === null) tabRows.delete(threadKey);
  else tabRows.set(threadKey, tabs);
  notify();
}

export function useBotChatTabs(threadKey: string) {
  const read = () => tabRows.get(threadKey) ?? null;
  return useSyncExternalStore(subscribe, read, read);
}

export function publishBotChatTabActions(
  threadKey: string,
  tabId: string,
  rows: ReadonlyArray<BotChatMenuRow> | null,
) {
  const key = `${threadKey}\n${tabId}`;
  if ((tabActions.get(key) ?? null) === rows) return;
  if (rows === null) tabActions.delete(key);
  else tabActions.set(key, rows);
  notify();
}

export function useBotChatTabActions(threadKey: string, tabId: string | null) {
  const read = () => (tabId === null ? null : (tabActions.get(`${threadKey}\n${tabId}`) ?? null));
  return useSyncExternalStore(subscribe, read, read);
}

export function setBotChatMenu(threadKey: string, menu: BotChatMenu | null) {
  if ((menus.get(threadKey) ?? null) === menu) return;
  if (menu === null) menus.delete(threadKey);
  else menus.set(threadKey, menu);
  notify();
}

export function useBotChatMenu(threadKey: string) {
  const read = () => menus.get(threadKey) ?? null;
  return useSyncExternalStore(subscribe, read, read);
}

export function markBotChatLeaving(threadKey: string) {
  leaving.add(threadKey);
}

export function takeBotChatLeaving(threadKey: string) {
  return leaving.delete(threadKey);
}

/**
 * A bot's chat on the phone: its tabs sit in a row under the composer, and a panel tab opens over
 * the chat with the composer still below it. Null everywhere else (regular threads, iPad, the
 * Duo, split view), which keep the top bar's buttons and the panel sheet.
 */
export function useBotChatChrome(environmentId: EnvironmentId | null, threadId: ThreadId | null) {
  const gt = useGT();
  const bot = useThreadBot(environmentId, threadId);
  const deviceType = useDeviceType();
  const { layout } = useAdaptiveWorkspaceLayout();
  const threadKey =
    environmentId !== null && threadId !== null ? botChatKey(environmentId, threadId) : "";
  const panelOpen = useBotChatPanelOpen(threadKey);
  if (
    bot === null ||
    environmentId === null ||
    threadId === null ||
    deviceType !== "phone" ||
    layout.usesSplitView
  ) {
    return null;
  }
  return {
    bot,
    threadKey,
    panelOpen,
    barInset: BOT_CHAT_BAR_INSET,
    placeholder: gt`Ask ${{ name: bot.agent.name }}`,
  };
}
