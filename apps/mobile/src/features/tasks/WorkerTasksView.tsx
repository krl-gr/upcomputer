import { LegendList, type LegendListRef } from "@legendapp/list/react-native";
import { useNavigation } from "@react-navigation/native";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { WHOLE_LIST } from "@t3tools/tasks-client/state/taskListStore";
import type { ScopedTaskListItem } from "@t3tools/tasks-client/state/taskPages";
import { OPEN_ALL_CONFIRM_ABOVE, openAllOfGroup } from "@t3tools/tasks-client/taskStatusGroups";
import { taskStatusChoices } from "@t3tools/tasks-client/taskStatusOptions";
import { CURRENT_TASK_WORKFLOW_VERSION } from "@t3tools/tasks-contracts/v1";
import { useGT } from "gt-react-native";
import { use, useEffect, useEffectEvent, useRef, useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { KeyboardController } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { UpIcon } from "../../components/up-icons/UpIcon";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import * as Dialog from "../../components/ui/Dialog";
import { EmptyState } from "../../components/ui/EmptyState";
import { RefreshControl } from "../../components/ui/RefreshControl";
import { useContentTopInset } from "../../components/ui/useBarInset";
import { NativeScrollView } from "../../native/NativeScrollViewMarker";
import { useNativeColumnLayoutMetrics } from "../../native/native-layout-metrics";
import { useProjects } from "../../state/entities";
import { BotChatPanelContext } from "../bots/chat/botChatPanelContext";
import { BotChatTaskListDrag } from "../bots/chat/BotChatTaskListDrag";
import { useAdaptiveWorkspaceLayout } from "../layout/adaptive-workspace-context";
import {
  useSelectsDetailOverPage,
  useSelectWorkspaceDetail,
} from "../layout/workspace/useSelectWorkspaceDetail";
import { useWorkspaceTabs } from "../layout/workspace/WorkspaceTabsContext";
import { TaskListRow } from "./TaskListRow";
import {
  appliedWorkerTaskFilterCount,
  newWorkerTaskParams,
  taskListEmptyState,
  taskListQuery,
  taskListSections,
  workerFiltersFor,
  type tasksEnvironments,
} from "./taskListState";
import { TasksToolbar } from "./TasksHeader";
import { updateTasksPreferences, useTasksPreferences } from "./tasksPreferences";
import { readTasksClient, useTasksAccess } from "./tasksRpc";
import { TaskTabsContext, type TaskTabTarget } from "./taskTabs";
import { useTaskList, useTaskListSettings } from "./useTasks";

type TaskListEntry =
  | {
      readonly type: "section";
      readonly key: string;
      readonly title: string;
      readonly count: number;
      readonly open: boolean;
      readonly tasks: readonly ScopedTaskListItem[];
    }
  | { readonly type: "task"; readonly key: string; readonly task: ScopedTaskListItem }
  | {
      readonly type: "more";
      readonly key: string;
      /** What loads: a status group, or the whole list. */
      readonly group: string;
      readonly loaded: number;
      readonly loading: boolean;
    };

/**
 * Tasks: one computer's worker tasks in the desktop's narrow table, grouped by status in
 * the user's order. The desktop's filters are on their own screen, which the header opens.
 */
export function WorkerTasksView(props: {
  readonly environmentId: EnvironmentId | null;
  readonly environment: ReturnType<typeof tasksEnvironments>[number] | null;
  readonly connected: boolean;
  readonly sidebar: boolean;
}) {
  const gt = useGT();
  const navigation = useNavigation();
  // Absent in the chat's side panel, which shows these views outside the workspace tabs.
  const workspace = useWorkspaceTabs();
  const allProjects = useProjects();
  const { environmentId, environment, connected, sidebar } = props;
  const insets = useSafeAreaInsets();
  const contentTopInset = useContentTopInset();
  const columnSafeBottom = useNativeColumnLayoutMetrics()?.safeArea.bottom;
  const bottomSafeArea =
    Platform.OS === "ios" ? (columnSafeBottom ?? insets.bottom) : insets.bottom;
  const listRef = useRef<LegendListRef>(null);
  const [initialScrollOffset] = useState(() => workspace?.getScrollOffset("tasks") ?? 0);
  const access = useTasksAccess(connected ? environmentId : null);
  const listSettings = useTaskListSettings(environmentId, access);
  // Grouping only; the statuses themselves come from the page and its counts.
  const workflowVersion = listSettings.workflowVersion ?? CURRENT_TASK_WORKFLOW_VERSION;
  const projects = allProjects.filter((project) => project.environmentId === environmentId);
  const projectById = new Map<string, EnvironmentProject>(
    projects.map((project) => [project.id, project]),
  );
  const { workerFilters, projectsWithTasks: known } = useTasksPreferences();
  const filters = workerFiltersFor(workerFilters, projects);
  // Collapsed groups load nothing until opened; their counts still show.
  const list = useTaskList(
    connected ? environmentId : null,
    access,
    listSettings.workflowVersion === null ? null : taskListQuery(filters, listSettings.settings),
  );
  const { view } = list;
  const tasks = view?.tasks ?? [];
  // New filters start at the list's top once their rows replace the previous ones.
  const scope = view?.scope ?? null;
  const shownScope = useRef(scope);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls the native list when the filters change on their own screen
  useEffect(() => {
    if (scope === null || shownScope.current === scope) return;
    const first = shownScope.current === null;
    shownScope.current = scope;
    if (!first) void listRef.current?.scrollToOffset({ offset: -contentTopInset, animated: false });
  }, [scope, contentTopInset, listRef, shownScope]);
  // The projects the Project filter lists first, remembered so a chosen one hides none.
  const seen = [...new Set([...known, ...tasks.map((task) => String(task.projectId))])];
  const newlySeen = seen.length > known.length ? seen.join(" ") : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stores the projects this page showed tasks of
  useEffect(() => {
    if (newlySeen !== null) updateTasksPreferences({ projectsWithTasks: newlySeen.split(" ") });
  }, [newlySeen]);
  const sections = taskListSections({
    tasks,
    counts: view?.counts ?? [],
    statuses: view?.statuses ?? [],
    status: view?.status ?? null,
    workflowVersion,
    settings: listSettings.settings,
  });
  /** The row after the loaded tasks of a group, or of the whole list, that has more. */
  const moreOf = (group: string, loaded: number): TaskListEntry[] => {
    const paging = view?.paging.get(group);
    return paging?.hasMore && loaded > 0
      ? [{ type: "more", key: `m:${group}`, group, loaded, loading: paging.loading }]
      : [];
  };
  const sectionEntries: TaskListEntry[] = sections.flatMap((section) => [
    ...(section.title
      ? [
          {
            type: "section" as const,
            key: `s:${section.key}`,
            title: section.title,
            count: section.count,
            open: section.open,
            tasks: section.tasks,
          },
        ]
      : []),
    ...section.tasks.map((task) => ({ type: "task" as const, key: `t:${task.id}`, task })),
    ...moreOf(section.key, section.tasks.length),
  ]);
  const entries = [...sectionEntries, ...moreOf(WHOLE_LIST, tasks.length)];
  // As text, so every row keeps its props while the list reports the same statuses again.
  const statusesKey = JSON.stringify(taskStatusChoices(view?.statuses ?? [], workflowVersion));
  const statusChoices = JSON.parse(statusesKey) as readonly string[];
  const appliedCount = appliedWorkerTaskFilterCount(filters);
  const error = view?.error;
  const emptyState = taskListEmptyState({
    environment,
    availability: access?.availability ?? null,
    initialLoading: list.loading,
    error,
    filtered: appliedCount > 0,
  });

  // The chat's side panel, where a task opens as a tab: "Open all" on a group's header.
  const taskTabs = use(TaskTabsContext);
  const leaveComposer = use(BotChatPanelContext)?.leaveComposer;
  const openGroup = (group: {
    readonly title: string;
    readonly count: number;
    readonly tasks: readonly ScopedTaskListItem[];
  }) => {
    if (!taskTabs) return;
    const { total, ask } = openAllOfGroup(group);
    const tasks: readonly TaskTabTarget[] = group.tasks.map((task) => ({
      environmentId: String(task.environmentId),
      taskId: String(task.id),
      title: task.title,
    }));
    if (!ask) return taskTabs.openBehind(tasks);
    const loaded = tasks.length;
    Dialog.alert(
      gt`Open ${{ count: loaded }} tasks?`,
      loaded < total
        ? gt`The list has loaded ${{ count: loaded }} of the ${{ total }} tasks in ${{ title: group.title }}. Each of them opens in its own tab. You stay on the list.`
        : gt`Each task in ${{ title: group.title }} opens in its own tab. You stay on the list.`,
      [
        { text: gt`Cancel`, style: "cancel" },
        ...(loaded > OPEN_ALL_CONFIRM_ABOVE
          ? [
              {
                text: gt`Open the first ${{ count: OPEN_ALL_CONFIRM_ABOVE }}`,
                onPress: () => taskTabs.openBehind(tasks.slice(0, OPEN_ALL_CONFIRM_ABOVE)),
              },
            ]
          : []),
        {
          text: loaded < total ? gt`Open ${{ count: loaded }}` : gt`Open all ${{ count: loaded }}`,
          onPress: () => taskTabs.openBehind(tasks),
        },
      ],
    );
  };

  const selectDetail = useSelectWorkspaceDetail();
  const overPage = useSelectsDetailOverPage();
  const { layout } = useAdaptiveWorkspaceLayout();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selectTask = (task: ScopedTaskListItem, runStatus?: string) => {
    // React Native's own dismiss does not reach a chat composer's native field.
    void KeyboardController.dismiss();
    setSelectedKey(`t:${task.id}`);
    selectDetail({
      name: "Task",
      params: {
        environmentId: String(task.environmentId),
        taskId: String(task.id),
        title: task.title,
        ...(runStatus === undefined ? {} : { runStatus }),
      },
    });
  };
  const canCreate = connected && access?.canMutateTasks === true;
  // The task page's status change; the change stream then moves the row to its new group.
  const moveStatus = (task: ScopedTaskListItem, status: string) => {
    void readTasksClient(task.environmentId)
      .tasks.update({ id: task.id, status })
      .catch((cause: unknown) =>
        Dialog.alert(
          gt`Couldn't change the status`,
          cause instanceof Error ? cause.message : String(cause),
        ),
      );
  };

  return (
    <View className={sidebar ? "flex-1 bg-drawer" : "flex-1 bg-screen"}>
      <TasksToolbar
        createLabel={gt`New task`}
        createTrack="tasks.create"
        createDisabled={!canCreate}
        onCreate={() =>
          environmentId !== null &&
          navigation.navigate("TaskCreate", {
            ...newWorkerTaskParams(environmentId, workerFilters, allProjects),
            ...(overPage ? { overPage: true } : {}),
          })
        }
        filterCount={appliedCount}
      />
      <BotChatTaskListDrag>
        {(scrollEnabled, onScroll) => (
          <LegendList
            ref={listRef}
            scrollEnabled={scrollEnabled}
            data={entries}
            extraData={layout.usesSplitView ? selectedKey : null}
            keyExtractor={(entry) => entry.key}
            getItemType={(entry) => entry.type}
            estimatedItemSize={64}
            drawDistance={1_000}
            refreshControl={
              <RefreshControl
                refreshing={false}
                onRefresh={list.refresh}
                progressViewOffset={Platform.OS === "ios" ? 60 : undefined}
              />
            }
            alwaysBounceVertical
            showsVerticalScrollIndicator={Platform.OS !== "android"}
            recycleItems
            renderScrollComponent={Platform.OS === "ios" ? NativeScrollView : undefined}
            contentInsetAdjustmentBehavior="never"
            contentInset={Platform.OS === "ios" ? { top: contentTopInset } : undefined}
            // In the side panel's tabs the list runs under floating controls on both edges.
            scrollIndicatorInsets={
              taskTabs ? { top: contentTopInset, bottom: bottomSafeArea } : undefined
            }
            automaticallyAdjustsScrollIndicatorInsets={taskTabs === null}
            initialScrollOffset={
              initialScrollOffset > 0 ? initialScrollOffset - contentTopInset : undefined
            }
            contentContainerStyle={{
              // Android has no content inset; 0 there unless the list runs under floating controls.
              paddingTop: 4 + (Platform.OS === "android" ? contentTopInset : 0),
              paddingBottom: Math.max(bottomSafeArea, workspace?.bottomClearance ?? 0),
            }}
            onScrollBeginDrag={leaveComposer}
            onScroll={(event) => {
              onScroll?.();
              workspace?.recordScrollOffset(
                "tasks",
                Math.max(0, event.nativeEvent.contentOffset.y + contentTopInset),
              );
            }}
            renderItem={({ item }) =>
              item.type === "section" ? (
                <StatusGroupHeader
                  title={item.title}
                  count={item.count}
                  open={item.open}
                  onToggle={() => listSettings.setGroupOpen(item.key.slice(2), !item.open)}
                  onOpenAll={taskTabs && item.tasks.length > 0 ? () => openGroup(item) : undefined}
                />
              ) : item.type === "more" ? (
                <MoreTasksRow
                  key={item.group}
                  group={item.group}
                  loaded={item.loaded}
                  loading={item.loading}
                  onLoad={list.loadMore}
                />
              ) : (
                <TaskListRow
                  task={item.task}
                  project={projectById.get(item.task.projectId) ?? null}
                  onSelect={selectTask}
                  statusChoices={canCreate ? statusChoices : []}
                  onMoveStatus={moveStatus}
                  // Beside its page only: on a phone the page covers the list, and Back returns to it.
                  selected={layout.usesSplitView && taskTabs === null && selectedKey === item.key}
                  sidebar={sidebar}
                />
              )
            }
            ListHeaderComponent={
              entries.length > 0 && error ? (
                <Text selectable className="px-4 py-1.5 text-sm text-foreground-muted">
                  {error}
                </Text>
              ) : undefined
            }
            ListEmptyComponent={<TaskListEmpty state={emptyState} error={error} />}
          />
        )}
      </BotChatTaskListDrag>
    </View>
  );
}

/**
 * The desktop's narrow group header in the Chats list's group header metrics: the status and a
 * chevron, and the count at the end, level with the rows' run counts.
 */
function StatusGroupHeader(props: {
  readonly title: string;
  readonly count: number;
  readonly open: boolean;
  readonly onToggle: () => void;
  /** Where tasks open as tabs: "Open all" stands in place of the count, as on the desktop. */
  readonly onOpenAll?: (() => void) | undefined;
}) {
  const gt = useGT();
  const toggle = (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: props.open }}
      accessibilityLabel={`${props.title}, ${props.count}`}
      accessibilityHint={props.open ? gt`Hides the group` : gt`Shows the group`}
      onPress={props.onToggle}
      className="min-h-[52px] min-w-0 flex-1 flex-row items-center gap-2 pt-2 active:opacity-60"
    >
      <View className="min-w-0 flex-1 flex-row items-center gap-1.5 py-2">
        <Text
          className="shrink text-base font-t3-medium text-foreground-tertiary"
          numberOfLines={1}
        >
          {props.title}
        </Text>
        <UpIcon
          name={props.open ? "chevron-down" : "chevron-right"}
          size={17}
          tintColorClassName="accent-icon-muted"
        />
      </View>
      {props.onOpenAll ? null : (
        <Text className="text-base tabular-nums text-foreground-tertiary">{props.count}</Text>
      )}
    </Pressable>
  );
  return (
    <View className="flex-row items-stretch gap-2 px-5">
      {toggle}
      {props.onOpenAll ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Open all tasks in ${{ title: props.title }}`}
          onPress={props.onOpenAll}
          hitSlop={{ left: 12, right: 8 }}
          className="justify-center pt-2 active:opacity-60"
        >
          <Text className="text-base text-foreground-tertiary">
            {gt({ context: "opens every task of a group, each in a tab of its own" })`Open all`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * The end of a group with more tasks. It loads them as it comes near the screen, so it is rarely
 * seen; after a failed load its button tries again. One height, so loading moves nothing.
 */
function MoreTasksRow(props: {
  readonly group: string;
  readonly loaded: number;
  readonly loading: boolean;
  readonly onLoad: (group: string) => void;
}) {
  const gt = useGT();
  const { group, loaded } = props;
  const loadAfter = useEffectEvent((_loaded: number) => props.onLoad(group));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the list draws this row only when it comes near the screen
  useEffect(() => loadAfter(loaded), [loaded]);
  return (
    <View className="h-20 items-center justify-center">
      {props.loading ? (
        <AppActivityIndicator
          colorClassName="accent-icon"
          accessibilityLabel={gt`Loading more tasks`}
        />
      ) : (
        <Button label={gt`Load more`} onPress={() => props.onLoad(group)} />
      )}
    </View>
  );
}

function TaskListEmpty(props: {
  readonly state: ReturnType<typeof taskListEmptyState>;
  readonly error: string | undefined;
}) {
  const gt = useGT();
  if (props.state === "loading" || props.state === "checking") {
    return (
      <View className="items-center py-12">
        <AppActivityIndicator colorClassName="accent-icon" accessibilityLabel={gt`Loading tasks`} />
      </View>
    );
  }
  const copy = {
    noEnvironment: {
      title: gt`Connect a computer`,
      detail: gt`Add an environment in Settings to see its tasks.`,
    },
    offline: {
      title: gt`Computer offline`,
      detail: gt`Reconnect to load its tasks.`,
    },
    unavailable: {
      title: gt`Tasks unavailable`,
      detail: gt`Update this computer's Up.computer to see its tasks here.`,
    },
    error: { title: gt`Couldn't load tasks`, detail: props.error ?? "" },
    filtered: { title: gt`No tasks match the current filters`, detail: "" },
    empty: {
      title: gt`No tasks yet`,
      detail: gt`Tap + to add one, or ask any thread to plan the work for you.`,
    },
  }[props.state];
  return (
    <View className="px-8 py-12">
      <EmptyState title={copy.title} detail={copy.detail} variant="plain" />
    </View>
  );
}
