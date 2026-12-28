import { createContext, use } from "react";
import type { SharedValue } from "react-native-reanimated";

import type { UpIconName } from "../../../components/up-icons/UpIcon";
import { floatingControlLayout } from "./floatingControlLayout";

/**
 * Set inside the phone's bot chat panel layer, which fills the screen: the composer and the tab
 * row float over its bottom edge, and cover this much of it. In split view (`beside`) the panel is
 * a column next to the chat, and only the tab row covers it.
 */
export const BotChatPanelContext = createContext<{
  readonly threadKey: string;
  readonly beside: boolean;
  readonly composerHeight: SharedValue<number>;
  /** The part of it that the cards above the composer take, such as an approval. */
  readonly cardsHeight: SharedValue<number>;
  /** The same height for layout, such as a list's bottom inset. */
  readonly composerInset: number;
  /** A panel tab is on screen; false while the chat is. */
  readonly shown: boolean;
  /** The panel's views may mount: it is shown, or the chat has settled since it opened. */
  readonly warm: boolean;
  /**
   * Takes the cursor out of the chat's composer, whose keyboard covers the tab row. A field in the
   * panel keeps its own. A list or page calls it as a finger starts to scroll it.
   */
  readonly leaveComposer: () => void;
} | null>(null);

/**
 * Inside the phone bot chat's panel, which Android keeps mounted, hidden and out of focus while
 * closed: a view there stays mounted out of focus, as on a screen the navigator covers, so it
 * opens again as it was instead of loading from blank.
 */
export function useInBotChatPanel() {
  return use(BotChatPanelContext) !== null;
}

/**
 * Set around a phone bot chat's screen, where the chat's floating controls (the working pill and
 * Scroll to end) are as roomy as its composer and hide while the side panel is open over them.
 * Null everywhere else, and inside the panel.
 */
export const BotChatScreenContext = createContext<{ readonly panelOpen: boolean } | null>(null);

/** Hides the chat's floating controls in the frame the panel opens, without their fade out. */
const HIDDEN_CONTROLS = { display: "none" } as const;

// As tall as the classes below draw them: Metro's rem polyfill (14) makes a spacing step 3.5, so
// h-11 is 38.5, and 52 is written out because h-13 would be 45.5.
const BOT_CHAT_LAYOUT = floatingControlLayout(52);
const THREAD_LAYOUT = floatingControlLayout(38.5);

/**
 * The size of the chat's floating controls and where they sit over the composer: roomier in a
 * phone's bot chat, upstream's `h-11` elsewhere. `hiddenStyle` while the side panel is open over them: they stay
 * mounted, as unmounting them would play their fade out over the opening panel.
 */
export function useBotChatFloatingControls() {
  const botChat = use(BotChatScreenContext);
  return botChat
    ? {
        ...BOT_CHAT_LAYOUT,
        hiddenStyle: botChat.panelOpen ? HIDDEN_CONTROLS : undefined,
        height: "h-[52px]",
        circle: "h-[52px] w-[52px]",
      }
    : {
        ...THREAD_LAYOUT,
        hiddenStyle: undefined,
        height: "h-11",
        circle: "h-11 w-11 android:h-11 android:w-11",
      };
}

/**
 * Set around each of the phone bot chat panel's tabs: a view hands it the rows its tab's menu
 * shows before Close, such as the Tasks list's New task and Filter, instead of drawing them.
 */
export const BotChatTabActionsContext = createContext<
  ((rows: ReadonlyArray<BotChatMenuRow> | null) => void) | null
>(null);

/** A row of the menu above the composer. */
export interface BotChatMenuRow {
  readonly id: string;
  readonly title: string;
  readonly icon: UpIconName;
  readonly disabled?: boolean;
  /** Why a disabled row can't be picked. */
  readonly hint?: string;
  readonly onPress?: () => void;
}
