import { use } from "react";
import { View } from "react-native";

import { AndroidHeaderIconButton } from "../../components/ui/AndroidScreenHeader.android";
import { CountBadge } from "../../components/ui/CountBadge";
import { WorkspaceAppBar } from "../../components/ui/WorkspaceAppBar.android";
import { BOT_CHAT_PANEL_CAPSULE } from "../bots/chat/BotChatPanelAppBar";
import { useInBotChatPanel } from "../bots/chat/botChatPanelContext";
import { ChromeCapsule } from "../bots/chat/ChromeCapsule";
import { NativeStackScreenOptions } from "../../native/StackHeader";
import { WorkspaceSlotOptionsContext } from "../../native/v5-workspace-context";
import { TasksOwnsAppBarContext } from "./tasksAppBarContext";
import type { TasksAppBarProps } from "./TasksAppBar.types";

/**
 * The Tasks tab's Material bar: the view's name, + and the filters under iOS's sliders icon.
 * In the chat side panel both buttons go to the panel's header row, as on iOS.
 */
export function TasksAppBar(props: TasksAppBarProps) {
  const ownsBar = use(TasksOwnsAppBarContext);
  const inPanel = use(WorkspaceSlotOptionsContext) !== null;
  const inBotChat = useInBotChatPanel();
  const { create, filters } = props;
  if (ownsBar)
    return (
      <WorkspaceAppBar
        title={props.title}
        create={create}
        filter={{
          accessibilityLabel: filters.accessibilityLabel,
          customized: false,
          count: filters.count,
          icon: "sliders",
          onPress: filters.onPress,
        }}
      />
    );
  if (!inPanel) return null;
  // The iPhone's order: the filters in the corner, + inward. In the bot chat, in the capsule the
  // other views' buttons sit in.
  const buttons = (
    <>
      <AndroidHeaderIconButton
        accessibilityLabel={create.accessibilityLabel}
        icon="plus"
        disabled={create.disabled}
        onPress={create.onPress}
      />
      <View>
        <AndroidHeaderIconButton
          accessibilityLabel={filters.accessibilityLabel}
          icon="up.sliders"
          onPress={filters.onPress}
        />
        <CountBadge count={filters.count} />
      </View>
    </>
  );
  const actions = inBotChat ? (
    <View>
      <ChromeCapsule style={BOT_CHAT_PANEL_CAPSULE}>{buttons}</ChromeCapsule>
    </View>
  ) : (
    <View className="flex-row items-center">{buttons}</View>
  );
  return (
    <NativeStackScreenOptions
      options={{ unstable_headerRightItems: () => [{ type: "custom", element: actions }] }}
      optionsVersion={[filters.count, create.disabled]}
    />
  );
}
