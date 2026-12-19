import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { createContext, useSyncExternalStore, type ReactNode } from "react";
import { Platform } from "react-native";
import type { SharedValue } from "react-native-reanimated";

import { useDeviceType } from "../../../native/native-layout-metrics";
import { useAdaptiveWorkspaceLayout } from "../../layout/adaptive-workspace-context";
import { useThreadBot } from "../botsData";

/** The bar's row of three buttons under the composer. */
export const BOT_CHAT_BAR_HEIGHT = 44;
/** The bar sits this far into the bottom safe area, toward the home indicator. */
export const BOT_CHAT_BAR_DROP = 12;
/** The room the composer leaves for the bar, on top of its usual bottom inset. */
export const BOT_CHAT_BAR_INSET = 34;

/**
 * Set inside the phone's bot chat panel layer, which fills the screen: the composer and the bar
 * float over its bottom edge, and cover this much of it.
 */
export const BotChatPanelContext = createContext<{
  readonly composerHeight: SharedValue<number>;
  /** The same height for layout, such as a list's bottom inset. */
  readonly composerInset: number;
} | null>(null);

// Whether a bot chat shows its side panel, by chat. Leaving the chat resets it to the chat.
const openPanels = new Set<string>();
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

export function markBotChatLeaving(threadKey: string) {
  leaving.add(threadKey);
}

export function takeBotChatLeaving(threadKey: string) {
  return leaving.delete(threadKey);
}

/**
 * A bot's chat on the phone: Back, chat and side panel sit under the composer, and the panel
 * opens over the chat with the composer still below it. Null everywhere else (regular threads,
 * iPad, the Duo, Android), which keep the top bar's buttons and the panel sheet.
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
    Platform.OS !== "ios" ||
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
