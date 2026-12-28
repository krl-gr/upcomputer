import { StackActions, useNavigation, useRoute, type Route } from "@react-navigation/native";
import { use } from "react";
import { KeyboardController } from "react-native-keyboard-controller";

import { botChatKey, setBotChatPanelOpen } from "../bots/chat/botChatChrome";
import { BotChatPanelContext, BotChatScreenContext } from "../bots/chat/botChatPanelContext";
import { openSidePanelTaskTab } from "../side-panel/sidePanelState";
import { updateSidePanel } from "../side-panel/sidePanelStore";
import { hasSplitPanel, revealSplitPanel } from "../side-panel/splitPanelChat";

/**
 * Opens the task a chat names: beside the messages of a phone's bot chat, and of any chat in split
 * view, as a tab of its side panel, and on a page of its own elsewhere, whose quotes go back to that chat. Inside the panel,
 * the panel makes a tab of the page.
 */
export function useOpenTask() {
  const navigation = useNavigation();
  const { name, params } =
    useRoute<Route<string, { environmentId?: string; threadId?: string } | undefined>>();
  const chat =
    name === "Thread" && params?.environmentId && params.threadId
      ? botChatKey(params.environmentId, params.threadId)
      : null;
  const inBotChat = use(BotChatScreenContext) !== null;
  const inPanel = use(BotChatPanelContext) !== null;
  return (task: {
    readonly environmentId: string;
    readonly taskId: string;
    readonly title: string;
  }) => {
    // React Native's own dismiss does not reach the composer's native field.
    void KeyboardController.dismiss();
    if (inBotChat && chat !== null) {
      updateSidePanel(chat, (state) => openSidePanelTaskTab(state, task));
      setBotChatPanelOpen(chat, true);
      return;
    }
    if (chat !== null && !inPanel && hasSplitPanel(chat)) {
      updateSidePanel(chat, (state) => openSidePanelTaskTab(state, task));
      revealSplitPanel(chat);
      return;
    }
    navigation.dispatch(StackActions.push("Task", { ...task, ...(chat === null ? {} : { chat }) }));
  };
}
