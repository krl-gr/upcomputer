import { KeyboardController } from "react-native-keyboard-controller";

import { goBackInSidePanel, isSidePanelBackOnChat } from "../../side-panel/sidePanelState";
import { readSidePanel, updateSidePanel } from "../../side-panel/sidePanelStore";
import { setBotChatPanelOpen } from "./botChatChrome";

/**
 * Back on a bot chat's panel tab, whichever way it was asked for: to the tab the person came from,
 * and from the first one to the chat. With the keyboard up it only closes the keyboard, so typing
 * is never lost to a stray swipe.
 */
export function goBackInBotChatPanel(threadKey: string) {
  if (KeyboardController.isVisible()) {
    void KeyboardController.dismiss();
    return;
  }
  updateSidePanel(threadKey, goBackInSidePanel);
  if (isSidePanelBackOnChat(readSidePanel(threadKey))) setBotChatPanelOpen(threadKey, false);
}
