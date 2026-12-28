import { useNavigation } from "@react-navigation/native";
import { useGT } from "gt-react-native";
import type { ComponentProps } from "react";
import { Platform } from "react-native";

import type { AppBarMenu, AppBarTitlePill } from "../../components/ui/AppBar.types";
import { useThreadBot } from "../bots/botsData";
import { BotChatHeader } from "../bots/chat/BotChatHeader";
import { useBotChatChrome, useBotChatPanelOpen } from "../bots/chat/botChatChrome";
import { BotCharacter } from "../bots/character/BotCharacter";
import {
  useAdaptiveWorkspaceLayout,
  useWorkspacePaneState,
} from "../layout/adaptive-workspace-context";
import { ThreadHeader } from "../threads/ThreadHeader";
import { useWorkspaceBackNavigation } from "../layout/workspace/useAndroidWorkspaceNavigation";
import { openSidePanelSurface } from "./sidePanelState";
import { SidePanelRailItems, useSidePanelRail } from "./sidePanelRail";
import { updateSidePanel, useSidePanel } from "./sidePanelStore";
import {
  useSidePanelEntries,
  type SidePanelEntriesInput,
  type SurfaceEntry,
} from "./useSidePanelEntries";

/**
 * A chat's bar: upstream's ThreadHeader with the bot's pill in place of the title, and with no
 * panel view open, the panel button as the views menu; picking one opens the panel on it.
 */
export function ChatThreadHeader(
  props: Omit<ComponentProps<typeof ThreadHeader>, "bot" | "panelMenu"> & {
    readonly sidePanel: SidePanelEntriesInput;
  },
) {
  const { sidePanel, ...headerProps } = props;
  const bot = useThreadBotPill(sidePanel.thread);
  const panelMenu = useSidePanelMenu(sidePanel, props.onOpenSidePanel);
  // On the phone a bot chat keeps its tabs under its composer.
  const underComposer = useBotChatChrome(sidePanel.thread.environmentId, sidePanel.thread.id);
  const panelOpen = useBotChatPanelOpen(underComposer?.threadKey ?? "");
  const leave = useWorkspaceBackNavigation();
  const rail = useSidePanelRail();
  const { panes } = useWorkspacePaneState();
  if (bot && underComposer) {
    return (
      <BotChatHeader
        title={props.title}
        pill={bot}
        hidden={panelOpen}
        activityMenu={props.activityMenu}
        onBack={leave}
      />
    );
  }
  return (
    <>
      <ThreadHeader {...headerProps} bot={bot} panelMenu={panelMenu} />
      {rail ? (
        <SidePanelRailItems
          threadKey={`${sidePanel.thread.environmentId}:${sidePanel.thread.id}`}
          shown={props.inspectorMode === "panel" && panes.auxiliaryPaneVisible}
        />
      ) : null}
    </>
  );
}

function useThreadBotPill(thread: SidePanelEntriesInput["thread"]): AppBarTitlePill | undefined {
  const gt = useGT();
  const navigation = useNavigation();
  const bot = useThreadBot(thread.environmentId, thread.id);
  if (!bot) return undefined;
  return {
    icon: (
      <BotCharacter
        id={bot.agent.id}
        appearance={bot.appearance}
        size={Platform.OS === "android" ? 30 : 22}
      />
    ),
    label: bot.agent.name,
    accessibilityLabel: gt`Settings for ${{ name: bot.agent.name }}`,
    onPress: () =>
      navigation.navigate("BotSettings", {
        environmentId: String(thread.environmentId),
        agentId: String(bot.agent.id),
      }),
  };
}

function useSidePanelMenu(
  input: SidePanelEntriesInput,
  onOpenSidePanel: (() => void) | undefined,
): AppBarMenu | undefined {
  const gt = useGT();
  const threadKey = `${input.thread.environmentId}:${input.thread.id}`;
  const panel = useSidePanel(threadKey);
  const { layout } = useAdaptiveWorkspaceLayout();
  const { entries, openPullRequest } = useSidePanelEntries(input);
  if (!onOpenSidePanel || panel.tabs.length > 0) return undefined;
  const open = (surface: SurfaceEntry["surface"]) => {
    if (surface === "pullRequest") return openPullRequest();
    updateSidePanel(threadKey, (state) => openSidePanelSurface(state, surface));
    onOpenSidePanel();
  };
  return {
    title: gt`Open view`,
    icon: layout.usesSplitView ? "sidebar.right" : "up.panel-bottom",
    items: entries.map((entry) => ({
      id: entry.surface,
      title: entry.label,
      icon: entry.symbol,
      ...(entry.available ? {} : { subtitle: entry.hint, disabled: true }),
      onPress: () => open(entry.surface),
    })),
  };
}
