import { StackActions, useNavigation } from "@react-navigation/native";
import { KeyboardController } from "react-native-keyboard-controller";

import { useWorkspaceBackNavigation } from "../../layout/workspace/useAndroidWorkspaceNavigation";
import { goBackInSidePanel, isSidePanelBackOnChat } from "../../side-panel/sidePanelState";
import { readSidePanel, updateSidePanel } from "../../side-panel/sidePanelStore";
import { setBotChatPanelOpen, useBotChatPanelOpen } from "./botChatChrome";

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

/**
 * Leaves a bot chat for where Back at the top left goes, whichever tab is on screen. The panel
 * holds a plain Back for its own tabs, so with one open this pops the chat itself.
 */
export function useLeaveBotChat(threadKey: string) {
  const navigation = useNavigation();
  const goBack = useWorkspaceBackNavigation();
  const panelOpen = useBotChatPanelOpen(threadKey);
  return () => {
    if (panelOpen && navigation.canGoBack()) navigation.dispatch(StackActions.pop());
    else goBack();
  };
}
