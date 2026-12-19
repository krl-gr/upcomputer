import { createContext } from "react";
import type { SharedValue } from "react-native-reanimated";

/**
 * Set inside the phone's bot chat panel layer, which fills the screen: the composer and the bar
 * float over its bottom edge, and cover this much of it.
 */
export const BotChatPanelContext = createContext<{
  readonly composerHeight: SharedValue<number>;
  /** The same height for layout, such as a list's bottom inset. */
  readonly composerInset: number;
} | null>(null);

/**
 * Set around a phone bot chat's screen, where the chat's floating controls (the working pill and
 * Scroll to end) are as roomy as its composer and hide while the side panel is open over them.
 * Null everywhere else, and inside the panel.
 */
export const BotChatScreenContext = createContext<{ readonly panelOpen: boolean } | null>(null);
