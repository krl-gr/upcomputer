import { StackActions, useNavigation } from "@react-navigation/native";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { runChat } from "@t3tools/tasks-client/runs/remoteRun";
import { canStopRun } from "@t3tools/tasks-client/runs/taskRuns";
import { runListStartsWithLatestRun } from "@t3tools/tasks-client/taskRunStatus";
import type { TaskAgentRun } from "@t3tools/tasks-contracts/v1";
import { useGT, useMessages } from "gt-react-native";
import { Platform, Pressable, View } from "react-native";
import { useResolveClassNames } from "uniwind";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { Menu } from "../../components/ui/Menu";
import { UpIcon } from "../../components/up-icons/UpIcon";
import { cn } from "../../lib/cn";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import { useServerConfigs } from "../../state/entities";
import { useOpenThreadLink } from "../threads/useOpenThreadLink";
import { modelSelectionLabel } from "../workers/modelLabel";
import { GroupedCard, TaskPageSection } from "./TaskDetailFields";
import { taskRunPresentation } from "./taskPresentation";
import { readTasksClient } from "./tasksRpc";
import type { TaskRunsData } from "./useTaskRuns";

function errorText(cause: unknown) {
  return cause instanceof Error ? cause.message : String(cause);
}

/**
 * The desktop's Runs section of a task page: each run's state, worker and model, newest first. A
 * run opens its chat; its menu messages it, and stops it while it is active.
 */
export function TaskRunsSection(props: {
  readonly environmentId: EnvironmentId;
  readonly data: TaskRunsData;
  /** The run-count status a run count opened the page with; null shows every run. */
  readonly filter: string | null;
  /** The task's status: its latest blocked run awaits input only while the task asks the person. */
  readonly taskStatus: string;
  readonly onShowAll: () => void;
  readonly canMutate: boolean;
}) {
  const gt = useGT();
  const messages = useMessages();
  const { data } = props;
  if (data.status === "unavailable") return null;
  const filterLabel =
    props.filter === null
      ? null
      : (taskRunPresentation(props.filter, messages, props.taskStatus)?.label ?? null);
  const note = (text: string) => (
    <Text className="px-1 text-base text-foreground-muted">{text}</Text>
  );
  return (
    <TaskPageSection
      title={gt({ context: "noun: a task's worker runs" })`Runs`}
      count={data.runs.length}
    >
      <View className="gap-2">
        {filterLabel !== null ? (
          <View className="flex-row items-center justify-between gap-3 px-1">
            <Text className="text-base text-foreground">{filterLabel}</Text>
            <Pressable accessibilityRole="button" hitSlop={8} onPress={props.onShowAll}>
              <Text className="text-base text-primary-text">{gt`Show all runs`}</Text>
            </Pressable>
          </View>
        ) : null}
        {data.status === "loading" && data.runs.length === 0 ? (
          <View className="flex-row items-center gap-2 px-1">
            <AppActivityIndicator size="small" colorClassName="accent-icon-muted" />
            <Text className="text-base text-foreground-muted">{gt`Loading worker runs...`}</Text>
          </View>
        ) : data.status === "error" && data.runs.length === 0 ? (
          note(gt`Could not refresh runs.`)
        ) : data.runs.length === 0 ? (
          note(
            props.filter === null
              ? gt`No worker has worked on this task yet.`
              : gt`No runs match this status.`,
          )
        ) : (
          <>
            {data.status === "error" ? note(gt`Could not refresh runs.`) : null}
            <GroupedCard>
              {data.runs.map((run, index) => (
                <TaskRunRow
                  key={run.id}
                  environmentId={props.environmentId}
                  run={run}
                  {...(index === 0 && runListStartsWithLatestRun(props.filter)
                    ? { taskStatus: props.taskStatus }
                    : {})}
                  workerName={data.workers.get(String(run.agentId))?.name ?? null}
                  canMutate={props.canMutate}
                  onChanged={data.refresh}
                />
              ))}
            </GroupedCard>
          </>
        )}
        {data.hasMore ? (
          <Pressable
            accessibilityRole="button"
            disabled={data.status === "loading"}
            className="min-h-11 justify-center self-start px-1 active:opacity-60"
            onPress={data.loadMore}
          >
            <Text className="text-base text-primary-text">{gt`Load more runs`}</Text>
          </Pressable>
        ) : null}
      </View>
    </TaskPageSection>
  );
}

function TaskRunRow(props: {
  readonly environmentId: EnvironmentId;
  readonly run: TaskAgentRun;
  /** Given only when the run is its task's latest. */
  readonly taskStatus?: string;
  readonly workerName: string | null;
  readonly canMutate: boolean;
  readonly onChanged: () => void;
}) {
  const gt = useGT();
  const messages = useMessages();
  const navigation = useNavigation();
  const ripple = useResolveClassNames("bg-subtle-strong");
  const providers = useServerConfigs().get(props.environmentId)?.providers ?? [];
  const { run } = props;
  const state = taskRunPresentation(run.status, messages, props.taskStatus, run.remoteWaitingFor);
  const stateLabel = state?.label ?? run.status;
  const worker = props.workerName ?? gt`Worker run`;
  const model = modelSelectionLabel(providers, run.modelSelection);
  const times = run.completedAt
    ? gt`Started ${{ started: formatCompactRelativeTime(run.startedAt, messages) }}, ended ${{ ended: formatCompactRelativeTime(run.completedAt, messages) }}`
    : gt`Started ${{ started: formatCompactRelativeTime(run.startedAt, messages) }}`;
  const stoppable = props.canMutate && canStopRun(run);

  const openThreadLink = useOpenThreadLink(props.environmentId);
  const chat = runChat(props.environmentId, run);
  const openChat = () => {
    const { environmentId, threadId } = chat;
    if (threadId === null) return;
    if (environmentId !== props.environmentId) {
      openThreadLink({ environmentId, threadId }, worker);
      return;
    }
    navigation.dispatch(
      StackActions.push("Thread", {
        environmentId: String(environmentId),
        threadId: String(threadId),
      }),
    );
  };
  const message = () =>
    navigation.dispatch(
      StackActions.push("TaskRunMessage", {
        environmentId: String(props.environmentId),
        runId: String(run.id),
        worker,
        active: run.completedAt === null,
      }),
    );
  const stop = () =>
    Dialog.confirm({
      title: gt`Stop this run?`,
      message: gt`${{ worker }} stops working on this task now.`,
      confirmText: gt({ context: "button that stops a worker run" })`Stop`,
      destructive: true,
      icon: "stop",
      onConfirm: () =>
        void readTasksClient(props.environmentId)
          .agents.stopRun({ id: run.id })
          .then(props.onChanged, (cause: unknown) =>
            Dialog.alert(gt`Couldn't stop the run`, errorText(cause)),
          ),
    });

  return (
    <View className="flex-row items-center">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[stateLabel, worker, model, times].join(", ")}
        accessibilityHint={gt`Opens the worker's chat for this run`}
        disabled={chat.threadId === null}
        onPress={openChat}
        android_ripple={{ color: ripple.backgroundColor }}
        className={cn(
          "min-h-14 min-w-0 flex-1 flex-row items-center gap-3 py-2.5 pl-4",
          Platform.OS === "android" ? undefined : "active:bg-foreground/5",
          props.canMutate ? "pr-1" : "pr-4",
        )}
      >
        <UpIcon
          name={state?.icon ?? "circle-dashed"}
          size={19}
          tintColorClassName={state?.tint ?? "accent-icon-muted"}
        />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text numberOfLines={1} className="text-base text-foreground">
            {worker}
          </Text>
          <Text numberOfLines={1} className="text-sm text-foreground-muted">
            <Text className={state?.text ?? "text-foreground-muted"}>{stateLabel}</Text>
            {model ? ` · ${model}` : ""}
          </Text>
        </View>
        <Text className="shrink-0 text-sm text-foreground-tertiary">
          {formatCompactRelativeTime(run.startedAt, messages)}
        </Text>
        {props.canMutate ? null : (
          <UpIcon name="chevron-right" size={15} tintColorClassName="accent-icon-muted" />
        )}
      </Pressable>
      {props.canMutate ? (
        <Menu
          title={worker}
          actions={[
            ...(chat.threadId === null
              ? []
              : [{ id: "open", title: gt`Open chat`, image: "text.bubble" }]),
            {
              id: "message",
              title: gt({ context: "menu item: send a message to a worker run" })`Message`,
              image: "paperplane",
            },
            ...(stoppable
              ? [
                  {
                    id: "stop",
                    title: gt({ context: "button that stops a worker run" })`Stop`,
                    image: "stop.circle",
                    attributes: { destructive: true },
                  },
                ]
              : []),
          ]}
          onPressAction={({ nativeEvent }) => {
            if (nativeEvent.event === "open") openChat();
            else if (nativeEvent.event === "message") message();
            else if (nativeEvent.event === "stop") stop();
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={gt`Run actions, ${{ worker }}`}
            className={cn(
              "items-center justify-center active:opacity-60",
              Platform.OS === "android" ? "size-12" : "size-11",
            )}
          >
            {Platform.OS === "android" ? (
              <SymbolView
                name={{ ios: "ellipsis", android: "more_vert" }}
                size={20}
                tintColorClassName="accent-icon-muted"
              />
            ) : (
              <UpIcon name="more-horizontal" size={19} tintColorClassName="accent-icon-muted" />
            )}
          </Pressable>
        </Menu>
      ) : null}
    </View>
  );
}
