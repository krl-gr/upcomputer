import { createContext, use } from "react";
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

/**
 * The size classes of the chat's floating controls: as tall as the bot chat's bar on the phone,
 * upstream's 44pt elsewhere. `hidden` while the side panel is open over them.
 */
export function useBotChatFloatingControls() {
  const botChat = use(BotChatScreenContext);
  return botChat
    ? // Android takes 52 in dp: Metro's rem polyfill (14) makes a spacing step 3.5, so h-13 is 45.5.
      {
        hidden: botChat.panelOpen,
        height: "h-13 android:h-[52px]",
        circle: "h-13 w-13 android:h-[52px] android:w-[52px]",
      }
    : { hidden: false, height: "h-11", circle: "h-11 w-11 android:h-11 android:w-11" };
}
