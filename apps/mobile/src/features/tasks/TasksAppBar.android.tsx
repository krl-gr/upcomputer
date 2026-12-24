import { use } from "react";
import { View } from "react-native";

import { AndroidAnchoredMenu } from "../../components/ui/AndroidAnchoredMenu.android";
import { AndroidHeaderIconButton } from "../../components/ui/AndroidScreenHeader.android";
import { Toolbar } from "../../components/ui/Toolbar";
import { WorkspaceAppBar } from "../../components/ui/WorkspaceAppBar.android";
import {
  appBarMenuItemsFromToolbar,
  findAppBarMenuItem,
  menuActionsFromAppBarItems,
} from "../../components/ui/menuActionItems";
import { BOT_CHAT_PANEL_CAPSULE } from "../bots/chat/BotChatPanelAppBar";
import { useInBotChatPanel } from "../bots/chat/botChatPanelContext";
import { ChromeCapsule } from "../bots/chat/ChromeCapsule";
import { NativeStackScreenOptions } from "../../native/StackHeader";
import { WorkspaceSlotOptionsContext } from "../../native/v5-workspace-context";
import { TasksOwnsAppBarContext } from "./tasksAppBarContext";
import type { TasksAppBarProps } from "./TasksAppBar.types";

const TOOLBAR_MENU_TYPES = { menu: Toolbar.Menu, action: Toolbar.MenuAction };

/**
 * The Tasks tab's Material bar: the view's name, + and one menu with the view picker and filters,
 * under iOS's sliders icon.
 * In the chat side panel the same menu and + go to the panel's header row, as on iOS.
 */
export function TasksAppBar(props: TasksAppBarProps) {
  const ownsBar = use(TasksOwnsAppBarContext);
  const inPanel = use(WorkspaceSlotOptionsContext) !== null;
  const inBotChat = useInBotChatPanel();
  const items = appBarMenuItemsFromToolbar(props.menu.sections, TOOLBAR_MENU_TYPES);
  const filter = {
    accessibilityLabel: props.menu.accessibilityLabel,
    customized: props.menu.applied,
    icon: "sliders" as const,
    actions: menuActionsFromAppBarItems(items),
    onSelect: (id: string) => findAppBarMenuItem(items, id)?.onPress(),
  };
  if (ownsBar)
    return (
      <WorkspaceAppBar
        title={props.title}
        titleContent={props.titleContent}
        create={props.create}
        filter={filter}
      />
    );
  if (!inPanel) return null;
  // The iPhone's order: the menu in the corner, + inward. In the bot chat, in the capsule the
  // other views' buttons sit in.
  const buttons = (
    <>
      <AndroidHeaderIconButton
        accessibilityLabel={props.create.accessibilityLabel}
        icon="plus"
        disabled={props.create.disabled}
        onPress={props.create.onPress}
      />
      <AndroidAnchoredMenu
        actions={filter.actions}
        onPressAction={({ nativeEvent }) => filter.onSelect(nativeEvent.event)}
      >
        {(open) => (
          <AndroidHeaderIconButton
            accessibilityLabel={filter.accessibilityLabel}
            icon="up.sliders"
            tinted={filter.customized}
            onPress={open}
          />
        )}
      </AndroidAnchoredMenu>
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
      optionsVersion={[props.menu.applied, props.create.disabled, filter.actions]}
    />
  );
}
