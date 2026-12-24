import { useNavigation } from "@react-navigation/native";
import { msg, useGT, useMessages } from "gt-react-native";
import { use, useLayoutEffect } from "react";
import { Platform } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { Toolbar } from "../../components/ui/Toolbar";
import { useAndroidControlSizing } from "../../components/ui/useAndroidControlSizing";
import { useControlTheme } from "../../components/ui/useControlTheme";
import { BotChatTabActionsContext } from "../bots/chat/botChatPanelContext";
import { TasksAppBar } from "./TasksAppBar";
import { trackedPress } from "../observability/uiAnalytics";
import { useTasksPreferences, type TasksView } from "./tasksPreferences";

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

/**
 * The Tasks tab's header buttons: + and the sliders, which open the view picker and every filter
 * on one screen. A count on the sliders says how many filters are on, as the desktop's does.
 */
export function TasksToolbar(props: {
  readonly createLabel: string;
  readonly createDisabled: boolean;
  readonly onCreate: () => void;
  /** The + button's tap name, desktop's: `tasks.create` or `automations.create`. */
  readonly createTrack: string;
  readonly filterCount: number;
}) {
  const gt = useGT();
  const navigation = useNavigation();
  const { colors } = useControlTheme();
  const title = useTasksHeaderTitle();
  const onCreate = trackedPress("button", props.createTrack, props.onCreate);
  const openFilters = () => navigation.navigate("TaskFilters");
  const { filterCount } = props;
  const filtersLabel =
    filterCount > 0 ? gt`Filters, ${{ count: filterCount }} applied` : gt`Filters`;
  // A phone bot chat's panel tab: + and the filters are rows of the tab's menu too.
  const toTabMenu = use(BotChatTabActionsContext);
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
      { id: "filters", title: filtersLabel, icon: "sliders", onPress: openFilters },
    ]);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- takes the rows back out of the tab's menu
  useLayoutEffect(() => (toTabMenu ? () => toTabMenu(null) : undefined), [toTabMenu]);
  if (Platform.OS === "android")
    return (
      <TasksAppBar
        title={title}
        create={{
          accessibilityLabel: props.createLabel,
          disabled: props.createDisabled,
          onPress: onCreate,
        }}
        filters={{ accessibilityLabel: filtersLabel, count: filterCount, onPress: openFilters }}
      />
    );
  // UIKit lays trailing items out from the edge inward: the filters sit in the corner.
  return (
    <Toolbar placement="right">
      <Toolbar.Button
        identifier="tasks-filters"
        accessibilityLabel={filtersLabel}
        icon="up.sliders"
        badge={
          filterCount > 0
            ? {
                value: filterCount,
                style: {
                  color: colors["--color-primary-foreground"],
                  backgroundColor: colors["--color-primary"],
                },
              }
            : undefined
        }
        onPress={openFilters}
      />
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
