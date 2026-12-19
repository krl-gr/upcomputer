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
