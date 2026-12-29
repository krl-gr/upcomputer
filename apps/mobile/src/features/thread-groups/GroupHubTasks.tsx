import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { WHOLE_LIST } from "@t3tools/tasks-client/state/taskListStore";
import type { ScopedTaskListItem } from "@t3tools/tasks-client/state/taskPages";
import { useGT } from "gt-react-native";
import { useEffect, useEffectEvent } from "react";
import { View } from "react-native";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { EmptyState } from "../../components/ui/EmptyState";
import { UpIcon } from "../../components/up-icons/UpIcon";
import { cn } from "../../lib/cn";
import { useProjects } from "../../state/entities";
import { connectedEnvironmentIdsAtom } from "../../state/presentation";
import { useWorkspaceState } from "../../state/workspace";
import { filterGroupTasks } from "../home/sidebar/threadGroupUpcomputer";
import { useOpenTask } from "../tasks/openTask";
import { TaskListRow } from "../tasks/TaskListRow";
import { DEFAULT_WORKER_TASK_FILTERS, taskListQuery } from "../tasks/taskListState";
import { taskStatusTone } from "../tasks/taskPresentation";
import { useTasksAccess } from "../tasks/tasksRpc";
import { useTaskList, useTaskListSettings } from "../tasks/useTasks";

/** The list pages through every task, so it stops at enough of the group's own. */
const ENOUGH_TASKS = 20;
/** It also stops after the first pages, 50 tasks each, and leaves the rest to a button. */
const AUTO_LOADED_TASKS = 150;

const NO_CHOICES: readonly string[] = [];

export function GroupHubTasks(props: {
  readonly members: ReadonlyMap<EnvironmentId, ReadonlySet<ThreadId>>;
}) {
  const gt = useGT();
  const { environments } = useWorkspaceState();
  if (props.members.size === 0) return <NoTasks />;
  return (
    <View className="gap-4">
      {[...props.members].map(([environmentId, threadIds]) => (
        <View key={environmentId}>
          {props.members.size > 1 ? (
            <Text
              accessibilityRole="header"
              className="px-5 pb-1 pt-2 text-base font-t3-medium text-foreground-tertiary"
              numberOfLines={1}
            >
              {environments.find((environment) => environment.environmentId === environmentId)
                ?.environmentLabel ?? gt`Unknown computer`}
            </Text>
          ) : null}
          <MachineTasks environmentId={environmentId} threadIds={threadIds} />
        </View>
      ))}
    </View>
  );
}

function NoTasks() {
  const gt = useGT();
  return (
    <EmptyState
      variant="plain"
      title={gt`No tasks yet`}
      detail={gt`Tasks these threads create show up here.`}
    />
  );
}

/** One machine's tasks that a thread of the group created, by status in the machine's order. */
function MachineTasks(props: {
  readonly environmentId: EnvironmentId;
  readonly threadIds: ReadonlySet<ThreadId>;
}) {
  const gt = useGT();
  const { environmentId } = props;
  const connected = useAtomValue(connectedEnvironmentIdsAtom).includes(environmentId);
  const access = useTasksAccess(connected ? environmentId : null);
  const { settings, workflowVersion } = useTaskListSettings(environmentId, access);
  const list = useTaskList(
    connected ? environmentId : null,
    access,
    workflowVersion === null
      ? null
      : taskListQuery(DEFAULT_WORKER_TASK_FILTERS, { ...settings, groupByStatus: false }),
  );
  const openTask = useOpenTask();
  const projects = useProjects();
  const { view } = list;
  const loaded = view?.tasks.length ?? 0;
  const tasks = filterGroupTasks(view?.tasks ?? [], props.threadIds);
  const paging = view?.paging.get(WHOLE_LIST);
  const hasMore = paging?.hasMore === true;
  const looksFurther =
    hasMore &&
    !paging.loading &&
    !view?.error &&
    tasks.length < ENOUGH_TASKS &&
    loaded < AUTO_LOADED_TASKS;
  const loadingMore = looksFurther || (hasMore && paging.loading);
  const loadAfter = useEffectEvent((_loaded: number) => list.loadMore(WHOLE_LIST));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the server for the next page until enough of its tasks belong to the group
  useEffect(() => {
    if (looksFurther) loadAfter(loaded);
  }, [looksFurther, loaded]);

  if (!connected)
    return (
      <EmptyState
        variant="plain"
        title={gt`Computer offline`}
        detail={gt`Reconnect to load its tasks.`}
      />
    );
  if (access?.availability === "unavailable")
    return (
      <EmptyState
        variant="plain"
        title={gt`Tasks unavailable`}
        detail={gt`Update this computer's Up.computer to see its tasks here.`}
      />
    );
  if (view?.error && tasks.length === 0)
    return (
      <EmptyState
        variant="plain"
        title={gt`Couldn't load tasks`}
        detail={view.error}
        actionLabel={gt`Retry`}
        onAction={list.refresh}
      />
    );
  if (tasks.length === 0 && hasMore && !loadingMore && !list.loading)
    return (
      <EmptyState
        variant="plain"
        title={gt`No tasks found so far`}
        detail={gt`This computer has more tasks that are not loaded yet.`}
        actionLabel={gt`Load more`}
        onAction={() => list.loadMore(WHOLE_LIST)}
      />
    );
  if (tasks.length === 0)
    return list.loading || hasMore ? (
      <View className="items-center py-12">
        <AppActivityIndicator colorClassName="accent-icon" accessibilityLabel={gt`Loading tasks`} />
      </View>
    ) : (
      <NoTasks />
    );

  const byStatus = new Map<string, ScopedTaskListItem[]>();
  for (const task of tasks) byStatus.set(task.status, [...(byStatus.get(task.status) ?? []), task]);
  const open = (task: ScopedTaskListItem) =>
    openTask({
      environmentId: String(task.environmentId),
      taskId: String(task.id),
      title: task.title,
    });
  return (
    <View>
      {[...byStatus].map(([status, rows]) => (
        <View key={status}>
          <StatusHeading status={status} count={rows.length} />
          {rows.map((task) => (
            <TaskListRow
              key={task.id}
              task={task}
              project={
                projects.find(
                  (project) =>
                    project.environmentId === environmentId && project.id === task.projectId,
                ) ?? null
              }
              onSelect={open}
              statusChoices={NO_CHOICES}
              onMoveStatus={() => undefined}
              selected={false}
              sidebar={false}
            />
          ))}
        </View>
      ))}
      {view?.error ? (
        <View className="items-center gap-3 px-5 py-4">
          <Text className="text-center text-sm text-foreground-muted">{view.error}</Text>
          <Button label={gt`Retry`} onPress={list.refresh} />
        </View>
      ) : hasMore ? (
        <View className="h-20 items-center justify-center">
          {loadingMore ? (
            <AppActivityIndicator
              colorClassName="accent-icon"
              accessibilityLabel={gt`Loading more tasks`}
            />
          ) : (
            <Button label={gt`Load more`} onPress={() => list.loadMore(WHOLE_LIST)} />
          )}
        </View>
      ) : null}
    </View>
  );
}

function StatusHeading(props: { readonly status: string; readonly count: number }) {
  const tone = taskStatusTone(props.status);
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={`${props.status}, ${props.count}`}
      className="flex-row items-center gap-1.5 px-5 pb-1 pt-3"
    >
      <UpIcon name={tone.icon} size={16} tintColorClassName={tone.tint} />
      <Text className={cn("shrink text-sm font-t3-medium", tone.text)} numberOfLines={1}>
        {props.status}
      </Text>
      <Text className="text-sm tabular-nums text-foreground-tertiary">{props.count}</Text>
    </View>
  );
}
