import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useSyncExternalStore, type ReactNode } from "react";
import { Platform } from "react-native";

import { COMPOSER_BOTTOM_GUTTER } from "../../../components/ComposerSurface";
import { useDeviceType } from "../../../native/native-layout-metrics";
import { useAdaptiveWorkspaceLayout } from "../../layout/adaptive-workspace-context";
import { useThreadBot } from "../botsData";

/** The bar's row of three buttons under the composer: on Android, roomier, as its composer. */
export const BOT_CHAT_BAR_HEIGHT = Platform.OS === "android" ? 52 : 44;
/**
 * The gap between an Android bot chat's bottom controls: the capsule over the composer, the
 * composer, the bar's buttons and the gesture handle. The gap between the side panel's tabs.
 */
export const BOT_CHAT_ANDROID_GAP = 8;
/**
 * The bar sits this far into the bottom safe area, toward the home indicator. On Android only as
 * far as leaves the gap above the gesture handle, which sits 10 to 14dp up in a 24dp inset.
 */
export const BOT_CHAT_BAR_DROP = Platform.OS === "android" ? 2 : 12;
/** The room the composer leaves for the bar, on top of its usual bottom inset. */
export const BOT_CHAT_BAR_INSET =
  Platform.OS === "android"
    ? // With the composer's own gutter, the gap above the bar.
      BOT_CHAT_BAR_HEIGHT - BOT_CHAT_BAR_DROP + BOT_CHAT_ANDROID_GAP - COMPOSER_BOTTOM_GUTTER
    : 34 + 12 - BOT_CHAT_BAR_DROP;
/** Android's row for the bot pill under the status bar, which iOS's navigation bar lays out. */
export const BOT_CHAT_TOP_BAR_HEIGHT = 64;
/** Android's floating controls at the top: the bot pill, the panel's tabs and "+". */
export const BOT_CHAT_TOP_CONTROL_HEIGHT = 48;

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
 * opens over the chat with the composer still below it. iPhone and Android phones alike. Null
 * everywhere else (regular threads, iPad, the Duo, split view), which keep the top bar's buttons
 * and the panel sheet.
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
