import { msg, useMessages } from "gt-react-native";
import { use, useLayoutEffect, type ReactNode } from "react";
import { Platform, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import {
  appBarMenuItemsFromToolbar,
  findAppBarMenuItem,
  menuActionsFromAppBarItems,
} from "../../components/ui/menuActionItems";
import { Toolbar } from "../../components/ui/Toolbar";
import { useAndroidControlSizing } from "../../components/ui/useAndroidControlSizing";
import { useControlTheme } from "../../components/ui/useControlTheme";
import { BotChatTabActionsContext } from "../bots/chat/botChatPanelContext";
import { TaskProjectTitle, useHeaderTitleMaxWidth } from "./TaskFilterRow";
import { TasksAppBar } from "./TasksAppBar";
import { trackedPress } from "../observability/uiAnalytics";
import { updateTasksPreferences, useTasksPreferences, type TasksView } from "./tasksPreferences";
import { useTaskProjectFilter } from "./useTaskProjectFilter";

const TOOLBAR_MENU_TYPES = { menu: Toolbar.Menu, action: Toolbar.MenuAction };

/** The views, in the desktop's names. The person's own tasks and routines are the Planner. */
export const TASKS_VIEWS: ReadonlyArray<{ readonly view: TasksView; readonly title: string }> = [
  { view: "workers", title: msg("Tasks") },
  { view: "automations", title: msg("Automations") },
];

/** The chosen view's name, for the native header title like every other tab's. */
export function useTasksHeaderTitle() {
  const messages = useMessages();
  const { view } = useTasksPreferences();
  return messages(TASKS_VIEWS.find((entry) => entry.view === view)?.title ?? TASKS_VIEWS[0]!.title);
}

function TasksHeaderTitle() {
  const messages = useMessages();
  const { scale } = useAndroidControlSizing();
  const { view } = useTasksPreferences();
  const title = TASKS_VIEWS.find((entry) => entry.view === view)?.title ?? TASKS_VIEWS[0]!.title;
  return (
    <Text
      accessibilityRole="header"
      allowFontScaling={Platform.OS === "ios"}
      maxFontSizeMultiplier={1.4}
      numberOfLines={1}
      className="font-t3-bold text-foreground"
      style={{ fontSize: 20 * scale, letterSpacing: -0.4 * scale }}
    >
      {messages(title)}
    </Text>
  );
}

/** The Tasks tab's header title: the chosen view's name. */
export function renderTasksHeaderTitle() {
  return <TasksHeaderTitle />;
}

/** The iPhone's native header title in the `title` draft: the view, and its project under it. */
export function TasksNativeHeaderTitle(props: { readonly columnWidth: number }) {
  const title = useTasksHeaderTitle();
  const { view } = useTasksPreferences();
  const filter = useTaskProjectFilter();
  const maxWidth = useHeaderTitleMaxWidth(props.columnWidth);
  return (
    <View style={{ width: maxWidth, minHeight: 44, justifyContent: "center" }}>
      {view === "workers" ? (
        <TaskProjectTitle title={title} filter={filter} maxWidth={maxWidth} />
      ) : (
        <TasksHeaderTitle />
      )}
    </View>
  );
}

/**
 * The Tasks tab's header buttons: + and one menu that picks the view and holds its filters or
 * list options, as the desktop's header does at narrow width. `sections` are menu items: build
 * them from `Toolbar.Menu` and `Toolbar.MenuAction` elements, not components.
 */
export function TasksToolbar(props: {
  readonly createLabel: string;
  readonly createDisabled: boolean;
  readonly onCreate: () => void;
  /** The + button's tap name, desktop's: `tasks.create` or `automations.create`. */
  readonly createTrack: string;
  readonly menuLabel: string;
  /** Filters differ from their defaults: the button shows it, as the desktop's count does. */
  readonly applied: boolean;
  readonly sections?: ReactNode;
  /** Android's own bar: a title of the view's, in place of its name. */
  readonly titleContent?: ReactNode;
}) {
  const messages = useMessages();
  const { view } = useTasksPreferences();
  const tint = useControlTheme().colors["--color-primary"];
  const title = useTasksHeaderTitle();
  const onCreate = trackedPress("button", props.createTrack, props.onCreate);
  const views = (
    <Toolbar.Menu inline title="">
      {TASKS_VIEWS.map((entry) => (
        <Toolbar.MenuAction
          key={entry.view}
          isOn={entry.view === view}
          onPress={() => updateTasksPreferences({ view: entry.view })}
        >
          {messages(entry.title)}
        </Toolbar.MenuAction>
      ))}
    </Toolbar.Menu>
  );
  // A phone bot chat's panel tab: + and the menu are rows of the tab's menu too.
  const toTabMenu = use(BotChatTabActionsContext);
  const menuItems = appBarMenuItemsFromToolbar([views, props.sections], TOOLBAR_MENU_TYPES);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands this render's rows to the tab's menu, which the row under the composer draws
  useLayoutEffect(() => {
    toTabMenu?.([
      {
        id: "create",
        title: props.createLabel,
        icon: "plus",
        disabled: props.createDisabled,
        onPress: onCreate,
      },
      {
        id: "menu",
        title: props.menuLabel,
        icon: "sliders",
        menu: {
          actions: menuActionsFromAppBarItems(menuItems),
          onAction: (id) => {
            const item = findAppBarMenuItem(menuItems, id);
            if (item && !item.disabled) item.onPress();
          },
        },
      },
    ]);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- takes the rows back out of the tab's menu
  useLayoutEffect(() => (toTabMenu ? () => toTabMenu(null) : undefined), [toTabMenu]);
  if (Platform.OS === "android")
    return (
      <TasksAppBar
        title={title}
        titleContent={props.titleContent}
        create={{
          accessibilityLabel: props.createLabel,
          disabled: props.createDisabled,
          onPress: onCreate,
        }}
        menu={{
          accessibilityLabel: props.menuLabel,
          applied: props.applied,
          sections: [views, props.sections],
        }}
      />
    );
  // UIKit lays trailing items out from the edge inward: the menu sits in the corner.
  return (
    <Toolbar placement="right">
      <Toolbar.Menu
        identifier="tasks-view-menu"
        accessibilityLabel={props.menuLabel}
        icon="up.sliders"
        tintColor={props.applied ? tint : undefined}
      >
        {views}
        {props.sections}
      </Toolbar.Menu>
      <Toolbar.Button
        identifier="tasks-create"
        accessibilityLabel={props.createLabel}
        icon="up.plus"
        disabled={props.createDisabled}
        onPress={onCreate}
      />
    </Toolbar>
  );
}
