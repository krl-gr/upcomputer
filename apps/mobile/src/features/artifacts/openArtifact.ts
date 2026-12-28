import { StackActions, useNavigation } from "@react-navigation/native";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ArtifactTarget } from "@t3tools/tasks-client/artifacts/artifactKeys";
import { parseArtifactHref } from "@t3tools/tasks-contracts/v1";
import { use } from "react";
import { KeyboardController } from "react-native-keyboard-controller";

import { setBotChatPanelOpen } from "../bots/chat/botChatChrome";
import { BotChatPanelContext, BotChatScreenContext } from "../bots/chat/botChatPanelContext";
import { openSidePanelArtifactTab } from "../side-panel/sidePanelState";
import { updateSidePanel } from "../side-panel/sidePanelStore";
import { hasSplitPanel, revealSplitPanel } from "../side-panel/splitPanelChat";
import { artifactStore, showVersion } from "./artifactData";

/**
 * Opens an artifact: beside the messages of a phone's bot chat, and of any chat in split view, as
 * a tab of its side panel, and on a page of its own elsewhere. `chatKey` names the chat it is opened from, where notes about it
 * go. Inside the panel, the panel makes a tab of the page.
 */
export function useOpenArtifact(chatKey: string | null) {
  const navigation = useNavigation();
  const inBotChat = use(BotChatScreenContext) !== null;
  const inPanel = use(BotChatPanelContext) !== null;
  return (target: ArtifactTarget) => {
    const { environmentId, id } = target;
    const title = artifactStore
      .readList(environmentId)
      .artifacts.find((artifact) => artifact.id === id)?.title;
    const params = {
      environmentId: String(environmentId),
      artifactId: String(id),
      ...(title === undefined ? {} : { title }),
    };
    showVersion(target, target.version);
    void KeyboardController.dismiss();
    if (inBotChat && chatKey !== null) {
      updateSidePanel(chatKey, (state) => openSidePanelArtifactTab(state, params));
      setBotChatPanelOpen(chatKey, true);
      return;
    }
    if (chatKey !== null && !inPanel && hasSplitPanel(chatKey)) {
      updateSidePanel(chatKey, (state) => openSidePanelArtifactTab(state, params));
      revealSplitPanel(chatKey);
      return;
    }
    navigation.dispatch(
      StackActions.push("Artifact", { ...params, ...(chatKey === null ? {} : { chat: chatKey }) }),
    );
  };
}

/** Follows a link when it names an artifact; false leaves it to the caller. */
export function useOpenArtifactLink(environmentId: EnvironmentId, chatKey: string | null) {
  const open = useOpenArtifact(chatKey);
  return (href: string): boolean => {
    const link = parseArtifactHref(href);
    if (link === null) return false;
    open({ environmentId, ...link });
    return true;
  };
}
