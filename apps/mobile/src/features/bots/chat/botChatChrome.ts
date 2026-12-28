import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react-native";
import { useSyncExternalStore, type ReactNode } from "react";
import { Platform } from "react-native";

import { COMPOSER_BOTTOM_GUTTER } from "../../../components/ComposerSurface";
import type { UpIconName } from "../../../components/up-icons/UpIcon";
import { useDeviceType } from "../../../native/native-layout-metrics";
import { useAdaptiveWorkspaceLayout } from "../../layout/adaptive-workspace-context";
import { showSidePanelOverChat } from "../../side-panel/sidePanelState";
import { updateSidePanel } from "../../side-panel/sidePanelStore";
import { useThreadBot } from "../botsData";
import type { BotChatMenuRow } from "./botChatPanelContext";
import type { DraggedItem } from "./draggedItem";
import { BOT_CHAT_GAP } from "./floatingControlLayout";

/**
 * The bot chat's floating controls, each platform's own size: Back, the bot pill and the menu at
 * the top, and the current tab under the composer, which wears their look.
 */
export const BOT_CHAT_CONTROL_HEIGHT = Platform.OS === "android" ? 48 : 44;
/** The row of tabs under the composer, as tall as its current tab. */
export const BOT_CHAT_BAR_HEIGHT = BOT_CHAT_CONTROL_HEIGHT;
/**
 * The bar sits this far into the bottom safe area, as far as leaves the gap above the home
 * indicator (its top 13pt up in the iPhone's 34pt inset). Android's gesture handle sits at a
 * different height on each phone, so there the bar keeps a fixed 4dp above the system inset:
 * about the composer's gap above the bar over a gesture handle, 4dp over the 3-button bar.
 */
export const BOT_CHAT_BAR_DROP = Platform.OS === "android" ? -4 : 13;
/** The room the composer leaves for the bar, on top of its usual bottom inset and gutter. */
export const BOT_CHAT_BAR_INSET =
  BOT_CHAT_BAR_HEIGHT - BOT_CHAT_BAR_DROP + BOT_CHAT_GAP - COMPOSER_BOTTOM_GUTTER;
/** Android's row for the bot pill under the status bar, which iOS's navigation bar lays out. */
export const BOT_CHAT_TOP_BAR_HEIGHT = 64;

/** One of the side panel's tabs in the row under the composer, after the chat's own. */
export interface BotChatTab {
  readonly id: string;
  readonly title: string;
  readonly icon: UpIconName;
  /** A task's or an artifact's own tab, which shows its title beside the icon. */
  readonly titled: boolean;
  /** A tab that shows a live meter in place of its icon: the Limits view's subscriptions. */
  readonly meter?: "limits";
  /** A task's or an artifact's own tab: what dragging the tab to the composer adds. */
  readonly item?: DraggedItem;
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
  readonly onCloseOthers: (id: string) => void;
  /** Puts a tab at this place among the panel's tabs, from dragging it along the row. */
  readonly onMove: (id: string, index: number) => void;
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
  // The person comes to the panel's tab from the chat, so closing that tab goes back to it.
  if (open) updateSidePanel(threadKey, showSidePanelOverChat);
  notify();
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
