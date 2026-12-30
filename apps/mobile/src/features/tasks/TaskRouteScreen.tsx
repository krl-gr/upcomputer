import { StackActions, useNavigation, type StaticScreenProps } from "@react-navigation/native";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import { offersLinkedEnvironments } from "@t3tools/client-runtime/link-request";
import { runChat } from "@t3tools/tasks-client/runs/remoteRun";
import { taskHistoryRecords, type TaskHistoryRecord } from "@t3tools/tasks-client/taskHistory";
import { taskStatusChoices } from "@t3tools/tasks-client/taskStatusOptions";
import {
  PERSON_DONE_STATUS,
  PERSON_OPEN_STATUS,
  sameTaskStatus,
  TaskId,
  type TaskActor,
  type TaskUpdateInput,
} from "@t3tools/tasks-contracts/v1";
import { msg, useGT, useMessages, type Msg } from "gt-react-native";
import { use, useEffect, useEffectEvent, useRef, useState } from "react";
import { Platform, Pressable, View, type ScrollViewInstance } from "react-native";

import { ProjectFavicon } from "../../components/ProjectFavicon";
import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppBar } from "../../components/ui/AppBar";
import { AppText as Text } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { EmptyState } from "../../components/ui/EmptyState";
import { Menu } from "../../components/ui/Menu";
import { RefreshControl } from "../../components/ui/RefreshControl";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { useContentBottomInset, useContentTopInset } from "../../components/ui/useBarInset";
import { UpIcon } from "../../components/up-icons/UpIcon";
import { useFormattingLocale } from "../../i18n/formattingLocale";
import type { MessageResolver } from "../../i18n/messages";
import { cn } from "../../lib/cn";
import { copyTextWithHaptic } from "../../lib/copyTextWithHaptic";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import { NativeScrollView } from "../../native/NativeScrollViewMarker";
import { useAdjustsForKeyboard } from "../keyboard/useAdjustsForKeyboard";
import { useProjects, useQuietThreadShell, useServerConfigs } from "../../state/entities";
import { useEnvironments } from "../../state/environments";
import { peerLinkEnvironment, useLinkedEnvironments } from "../../state/peerLinks";
import { useEnvironmentQuery } from "../../state/query";
import { useWorkspaceState } from "../../state/workspace";
import { BotChatPanelContext } from "../bots/chat/botChatPanelContext";
import {
  useAndroidWorkspaceBack,
  useFloatingTabsPageInset,
  useWorkspacePageBackButton,
} from "../layout/workspace/useAndroidWorkspaceNavigation";
import {
  DetailRow,
  DetailValue,
  GroupedCard,
  TaskDescriptionField,
  TaskPageSection,
  TaskTitleField,
} from "./TaskDetailFields";
import { usePlannerAvailability } from "./planner/plannerData";
import { PlannerTaskSchedule } from "./planner/PlannerTaskSchedule";
import { useOpenThreadLink } from "../threads/useOpenThreadLink";
import { CitableTaskOutput } from "./CitableTaskOutput";
import { TaskRunsSection } from "./TaskRunsSection";
import { taskStatusTone } from "./taskPresentation";
import { TaskTagChip } from "./TaskTagChip";
import { useTagLabelOf } from "./useTagLabelOf";
import { readTasksClient, useTasksAccess } from "./tasksRpc";
import { TaskTabContext } from "./taskTabs";
import { useCiteTaskOutput } from "./useCiteTaskOutput";
import { useTaskRuns } from "./useTaskRuns";
import { useTaskDetail, useTaskWorkflow } from "./useTasks";

export type TaskRouteParams = {
  readonly environmentId: string;
  readonly taskId: string;
  /** The row's title, shown while the task loads. */
  readonly title?: string;
  /** A run count's status: the page opens on the runs in it. */
  readonly runStatus?: string;
  /** The chat it is open beside, `environment:thread`, where quotes from its output go. */
  readonly chat?: string;
};

// Selecting another task reuses this route, so its busy state and errors are keyed.
export function TaskRouteScreen({ route }: StaticScreenProps<TaskRouteParams>) {
  return (
    <TaskRoute
      key={`${route.params.environmentId}:${route.params.taskId}:${route.params.runStatus ?? ""}`}
      params={route.params}
    />
  );
}

function formatDate(iso: string, locale: string) {
  return new Date(iso).toLocaleDateString(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatDateTime(iso: string, locale: string) {
  return new Date(iso).toLocaleString(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function errorText(cause: unknown) {
  return cause instanceof Error ? cause.message : String(cause);
}

/**
 * The desktop's task page (`TasksView` detail) stacked for the phone, in its order: the title,
 * Description and Output, then the Details column's Details, Runs and History sections.
 */
function TaskRoute({ params }: { readonly params: TaskRouteParams }) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const navigation = useNavigation();
  const tab = use(TaskTabContext);
  // Up.computer: in the bot chat's side panel, system Back closes the panel, not this tab.
  const returnToList = useAndroidWorkspaceBack({ enabled: tab === null });
  const onBack = useWorkspacePageBackButton(returnToList);
  const tabsInset = useFloatingTabsPageInset();
  const environmentId = EnvironmentId.make(params.environmentId);
  const taskId = TaskId.make(params.taskId);
  const { environments } = useWorkspaceState();
  const environment = environments.find((entry) => entry.environmentId === environmentId);
  const connected = environment?.connectionState === "connected";
  const access = useTasksAccess(connected ? environmentId : null);
  const tagLabelOf = useTagLabelOf(environmentId);
  const workflow = useTaskWorkflow(environmentId, access);
  const detail = useTaskDetail(environmentId, taskId, access);
  const [runFilter, setRunFilter] = useState<string | null>(params.runStatus ?? null);
  const runs = useTaskRuns(environmentId, taskId, access, runFilter);
  const task = detail.task;
  const project = useProjects().find(
    (entry) => entry.environmentId === environmentId && entry.id === task?.projectId,
  );
  const cite = useCiteTaskOutput({
    environmentId,
    task,
    chatKey: params.chat ?? null,
    projectTitle: project?.title,
  });
  const [refreshing, setRefreshing] = useState(false);
  const [busyField, setBusyField] = useState<string | null>(null);
  // A task's own tab in the side panel: no bar, and the tab shows the title.
  const contentTopInset = useContentTopInset();
  const contentBottomInset = useContentBottomInset();
  const tabInsets = tab ? { top: contentTopInset, bottom: contentBottomInset } : undefined;
  const tabTitle = task?.title;
  const reportTabTitle = useEffectEvent((title: string) => tab?.onTitle(title));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the tab strip reads a task tab's title from the side panel's store, outside this page
  useEffect(() => {
    if (tabTitle !== undefined) reportTabTitle(tabTitle);
  }, [tabTitle]);
  const canEdit = connected && access?.canMutateTasks === true && task !== null;
  const plannerReady =
    usePlannerAvailability(
      connected && access?.availability === "enabled" ? environmentId : null,
    ) === "enabled";
  const archived = task?.archivedAt != null;
  const scrollRef = useRef<ScrollViewInstance>(null);
  const leaveComposer = use(BotChatPanelContext)?.leaveComposer;
  const adjustsForKeyboard = useAdjustsForKeyboard();
  const scrolledToRuns = useRef(params.runStatus === undefined);
  // Android's bar shows the title once the page's own title has scrolled under it.
  const [titleBottom, setTitleBottom] = useState(0);
  const [titleUnderBar, setTitleUnderBar] = useState(false);

  const updateTask = async (field: string, update: Omit<TaskUpdateInput, "id">) => {
    if (!task) return false;
    setBusyField(field);
    const saved = await readTasksClient(environmentId)
      .tasks.update({ id: task.id, ...update })
      .then(
        (updated) => {
          detail.applyLocal(updated);
          return true;
        },
        (cause: unknown) => {
          Dialog.alert(gt`Couldn't save the task`, errorText(cause));
          return false;
        },
      );
    setBusyField(null);
    return saved;
  };
  const setArchived = async (archive: boolean) => {
    if (!task || busyField !== null) return;
    setBusyField("archive");
    const client = readTasksClient(environmentId);
    await (archive ? client.tasks.archive : client.tasks.unarchive)({ ids: [task.id] }).then(
      () => detail.refresh(),
      (cause: unknown) =>
        Dialog.alert(
          archive ? gt`Failed to archive task` : gt`Failed to unarchive task`,
          errorText(cause),
        ),
    );
    setBusyField(null);
  };
  const refresh = () => {
    runs.refresh();
    return detail.refresh();
  };
  const openThread = (threadId: ThreadId) =>
    navigation.dispatch(
      StackActions.push("Thread", {
        environmentId: String(environmentId),
        threadId: String(threadId),
      }),
    );
  const openThreadLink = useOpenThreadLink(environmentId);
  const latestRun = runFilter === null ? (runs.runs[0] ?? null) : null;
  const latestChat = latestRun === null ? null : runChat(environmentId, latestRun);
  const transcriptId = latestChat?.threadId ?? null;
  const runsOn = runs.newest?.remoteEnvironmentId ?? null;
  const workerOfRun = (runId: string) => {
    const run = runs.runs.find((entry) => entry.id === runId);
    return run ? (runs.workers.get(String(run.agentId))?.name ?? null) : null;
  };
  const output =
    task !== null && task.output !== null && task.output.trim() !== "" ? task.output : null;
  const cwd = project?.workspaceRoot ?? null;
  const statusChoices = !canEdit
    ? []
    : task.audience === "person"
      ? [PERSON_OPEN_STATUS, PERSON_DONE_STATUS]
      : workflow.version !== null
        ? taskStatusChoices([...workflow.statusesInUse, task.status], workflow.version)
        : [];

  const archiveLabel = archived
    ? gt({ context: "button that unarchives a task" })`Unarchive`
    : gt({ context: "button that archives a task" })`Archive`;
  const moreItems = [
    ...(latestChat !== null && transcriptId !== null
      ? [
          {
            id: "transcript",
            title: gt`Open worker transcript`,
            icon: "text.bubble",
            onPress: () =>
              latestChat.environmentId === environmentId
                ? openThread(transcriptId)
                : openThreadLink({
                    environmentId: latestChat.environmentId,
                    threadId: transcriptId,
                  }),
          },
        ]
      : []),
    // The desktop's header action: Archive, or Unarchive for an archived task. A task's own
    // tab has it as a button beside the menu.
    ...(canEdit && !tab
      ? [
          {
            id: "archive",
            title: archiveLabel,
            icon: archived ? "tray.and.arrow.up" : "archivebox",
            disabled: busyField !== null,
            onPress: () => void setArchived(!archived),
          },
        ]
      : []),
    {
      id: "copy-id",
      title: gt`Copy task ID`,
      icon: "doc.on.doc",
      onPress: () => copyTextWithHaptic(String(taskId)),
    },
    {
      id: "refresh",
      title: gt`Refresh`,
      icon: "arrow.clockwise",
      onPress: () => void refresh(),
    },
  ];

  return (
    <View className="flex-1 bg-screen" style={{ paddingBottom: tabsInset }}>
      {tab ? null : (
        <AppBar
          title={task?.title ?? params.title ?? gt`Task`}
          hideTitle={Platform.OS !== "android" || !titleUnderBar}
          onBack={onBack}
          menus={[{ title: gt`More actions`, icon: "up.more-horizontal", items: moreItems }]}
        />
      )}
      <ScreenContent avoidsKeyboard={tab === null}>
        <NativeScrollView
          ref={scrollRef}
          className="flex-1"
          // A tab's insets are the panel's floating controls, which UIKit's safe area doesn't know.
          contentInsetAdjustmentBehavior={tabInsets ? "never" : "automatic"}
          contentInset={tabInsets}
          contentOffset={tabInsets && { x: 0, y: -tabInsets.top }}
          scrollIndicatorInsets={tabInsets}
          automaticallyAdjustsScrollIndicatorInsets={tabInsets === undefined}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets={adjustsForKeyboard}
          onScrollBeginDrag={leaveComposer}
          scrollEventThrottle={Platform.OS === "android" ? 32 : undefined}
          onScroll={
            Platform.OS === "android"
              ? (event) => {
                  const under = titleBottom > 0 && event.nativeEvent.contentOffset.y > titleBottom;
                  if (under !== titleUnderBar) setTitleUnderBar(under);
                }
              : undefined
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void refresh().finally(() => setRefreshing(false));
              }}
            />
          }
          // Android has no content inset: a tab pads clear of the panel's controls instead.
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 12 + (Platform.OS === "android" ? (tabInsets?.top ?? 0) : 0),
            paddingBottom: 40 + (Platform.OS === "android" ? (tabInsets?.bottom ?? 0) : 0),
          }}
        >
          {task === null ? (
            detail.status === "loading" || (!connected && detail.status !== "error") ? (
              connected ? (
                <AppActivityIndicator
                  className="my-12"
                  colorClassName="accent-icon"
                  accessibilityLabel={gt`Loading task`}
                />
              ) : (
                <EmptyState
                  title={gt`Computer offline`}
                  detail={gt`Reconnect to load this task.`}
                  variant="plain"
                />
              )
            ) : (
              <EmptyState
                title={
                  detail.status === "missing" ? gt`Task not found` : gt`Couldn't load this task`
                }
                detail={
                  detail.status === "missing"
                    ? gt`It may have been deleted or archived.`
                    : (detail.error ?? "")
                }
                variant="plain"
              />
            )
          ) : (
            <View className="gap-2">
              <View
                className="gap-1.5 px-1 pb-2"
                onLayout={
                  Platform.OS === "android"
                    ? (event) => {
                        const { y, height } = event.nativeEvent.layout;
                        setTitleBottom(y + height);
                      }
                    : undefined
                }
              >
                <TaskTitleField
                  key={`${task.id}:title`}
                  value={task.title}
                  tab={tab !== null}
                  canEdit={canEdit}
                  onSave={(title) => updateTask("title", { title })}
                />
                {archived ? (
                  <Text className="text-sm text-foreground-muted">
                    {gt({ context: "status of an archived task" })`Archived`}
                  </Text>
                ) : null}
                {canEdit || connected ? null : (
                  <Text className="text-sm text-foreground-muted">
                    {gt`Reconnect to this computer to change this task.`}
                  </Text>
                )}
              </View>

              {/* As on the desktop: collapsed when the task has output. */}
              <TaskDescriptionField
                key={`${task.id}:description`}
                value={task.description}
                canEdit={canEdit}
                defaultOpen={output === null}
                environmentId={environmentId}
                cwd={cwd}
                onSave={(description) => updateTask("description", { description })}
              />

              {output !== null ? (
                <TaskPageSection title={gt`Output`}>
                  <View className="px-1">
                    <CitableTaskOutput
                      output={output}
                      environmentId={environmentId}
                      cwd={cwd}
                      task={task}
                      onCite={cite}
                    />
                  </View>
                </TaskPageSection>
              ) : null}

              <TaskPageSection title={gt`Details`}>
                <GroupedCard>
                  <TaskStatusRow
                    status={task.status}
                    choices={statusChoices}
                    busy={busyField === "status"}
                    onMove={(status) => {
                      if (status !== task.status) void updateTask("status", { status });
                    }}
                  />
                  <DetailRow label={gt`Project`}>
                    <View className="min-w-0 shrink flex-row items-center justify-end gap-2">
                      {project ? (
                        <ProjectFavicon
                          environmentId={environmentId}
                          faviconPath={project.faviconPath}
                          projectIcon={project.projectIcon}
                          size={18}
                          projectTitle={project.title}
                          workspaceRoot={project.workspaceRoot}
                        />
                      ) : null}
                      <DetailValue>{project?.title ?? gt`No project`}</DetailValue>
                    </View>
                  </DetailRow>
                  {/* A person task's tags stay hidden, as on the desktop. */}
                  {task.audience === "person" ? null : (
                    <DetailRow
                      label={gt`Tags`}
                      accessibilityValue={
                        task.tags.length > 0
                          ? task.tags.map(tagLabelOf).join(", ")
                          : gt({ context: "a task has no tags" })`None`
                      }
                      chevron={canEdit}
                      onPress={
                        canEdit
                          ? () =>
                              navigation.dispatch(
                                StackActions.push("TaskTags", {
                                  environmentId: String(environmentId),
                                  taskId: String(task.id),
                                  title: task.title,
                                }),
                              )
                          : undefined
                      }
                    >
                      {task.tags.length > 0 ? (
                        <View className="min-w-0 shrink flex-row flex-wrap justify-end gap-1.5">
                          {task.tags.map((tag) => (
                            <TaskTagChip key={tag} tag={tagLabelOf(tag)} />
                          ))}
                        </View>
                      ) : (
                        <DetailValue>{gt({ context: "a task has no tags" })`None`}</DetailValue>
                      )}
                    </DetailRow>
                  )}
                  {runsOn === null ? null : (
                    <RunsOnRow environmentId={environmentId} computerId={runsOn} />
                  )}
                  {task.sourceThreadId ? (
                    <SourceThreadRow
                      environmentId={environmentId}
                      threadId={task.sourceThreadId}
                      onOpen={openThread}
                    />
                  ) : null}
                  <DetailRow label={gt({ context: "date a task was created" })`Created`}>
                    <DetailValue>{formatDate(task.createdAt, locale)}</DetailValue>
                  </DetailRow>
                  <DetailRow label={gt({ context: "date a task was last updated" })`Updated`}>
                    <DetailValue>{formatDate(task.updatedAt, locale)}</DetailValue>
                  </DetailRow>
                  {task.archivedAt ? (
                    <DetailRow label={gt({ context: "date a task was archived" })`Archived`}>
                      <DetailValue>{formatDateTime(task.archivedAt, locale)}</DetailValue>
                    </DetailRow>
                  ) : null}
                  {task.notBefore ? (
                    <DetailRow label={gt`Not before`}>
                      <DetailValue>{formatDateTime(task.notBefore, locale)}</DetailValue>
                    </DetailRow>
                  ) : null}
                  {tab ? (
                    <TaskTabActionsRow
                      items={moreItems}
                      archiveLabel={canEdit ? archiveLabel : null}
                      archiveDisabled={busyField !== null}
                      onArchive={() => void setArchived(!archived)}
                    />
                  ) : null}
                </GroupedCard>
                {workflow.error && task.audience !== "person" ? (
                  <Text selectable className="px-4 pt-2 text-xs text-foreground-muted">
                    {gt`Couldn't load this computer's task statuses: ${{ error: workflow.error }}`}
                  </Text>
                ) : null}
              </TaskPageSection>

              {/* Up.computer: a person task shows its schedule, as the desktop's planner window. */}
              {task.audience === "person" && plannerReady ? (
                <PlannerTaskSchedule
                  environmentId={environmentId}
                  taskId={task.id}
                  canEdit={canEdit}
                />
              ) : (
                <View
                  onLayout={(event) => {
                    // A run count opened the page: show its runs.
                    if (scrolledToRuns.current) return;
                    scrolledToRuns.current = true;
                    const y = event.nativeEvent.layout.y;
                    setTimeout(() => scrollRef.current?.scrollTo({ y, animated: true }), 0);
                  }}
                >
                  <TaskRunsSection
                    environmentId={environmentId}
                    data={runs}
                    filter={runFilter}
                    taskStatus={task.status}
                    onShowAll={() => setRunFilter(null)}
                    canMutate={connected && access?.canMutateTasks === true}
                  />
                </View>
              )}

              <TaskHistorySection
                records={detail.events === null ? null : taskHistoryRecords(detail.events)}
                workerOfRun={workerOfRun}
              />
            </View>
          )}
        </NativeScrollView>
      </ScreenContent>
    </View>
  );
}

/**
 * The last Details row of a task's own tab, which has no bar: the "..." menu, then Archive.
 */
function TaskTabActionsRow(props: {
  readonly items: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly icon: string;
    readonly onPress: () => void;
  }>;
  /** Null where the task can't be changed. */
  readonly archiveLabel: string | null;
  readonly archiveDisabled: boolean;
  readonly onArchive: () => void;
}) {
  const gt = useGT();
  return (
    <View className="min-h-11 flex-row items-center justify-end gap-1 px-2">
      <Menu
        accessible
        accessibilityRole="button"
        accessibilityLabel={gt`More actions`}
        actions={props.items.map((item) => ({ id: item.id, title: item.title, image: item.icon }))}
        onPressAction={({ nativeEvent }) =>
          props.items.find((item) => item.id === nativeEvent.event)?.onPress()
        }
      >
        <View className="h-11 w-11 items-center justify-center">
          <UpIcon name="more-horizontal" size={20} tintColorClassName="accent-icon-muted" />
        </View>
      </Menu>
      {props.archiveLabel === null ? null : (
        <Pressable
          accessibilityRole="button"
          disabled={props.archiveDisabled}
          onPress={props.onArchive}
          hitSlop={4}
          className="h-11 justify-center px-2 active:opacity-60"
        >
          <Text className="text-base text-foreground-muted">{props.archiveLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** The Details Status row: an iOS pop-up button over the statuses the task can move to. */
function TaskStatusRow(props: {
  readonly status: string;
  readonly choices: readonly string[];
  readonly busy: boolean;
  readonly onMove: (status: string) => void;
}) {
  const gt = useGT();
  const tone = taskStatusTone(props.status);
  const movable = props.choices.length > 0;
  const row = (
    <Pressable
      accessibilityRole={movable ? "button" : undefined}
      accessibilityLabel={gt`Status, ${{ status: props.status }}`}
      accessibilityHint={movable ? gt`Changes the task's status` : undefined}
      disabled={!movable || props.busy}
      className="min-h-11 flex-row items-center gap-3 px-4 py-2.5 active:bg-foreground/5"
    >
      <Text className="shrink-0 text-base text-foreground">{gt`Status`}</Text>
      <View className="min-w-0 flex-1 flex-row items-center justify-end gap-1.5">
        <UpIcon name={tone.icon} size={17} tintColorClassName={tone.tint} />
        <Text numberOfLines={1} className={cn("shrink text-base font-t3-medium", tone.text)}>
          {props.status}
        </Text>
        {props.busy ? (
          <AppActivityIndicator size="small" colorClassName="accent-icon-muted" />
        ) : movable ? (
          <UpIcon name="chevrons-up-down" size={15} tintColorClassName="accent-icon-muted" />
        ) : null}
      </View>
    </Pressable>
  );
  if (!movable) return row;
  return (
    <Menu
      title={gt`Move to`}
      // The status name is the id: statuses are unique within a workflow.
      actions={props.choices.map((status) => ({
        id: status,
        title: status,
        state: sameTaskStatus(status, props.status) ? "on" : "off",
      }))}
      onPressAction={({ nativeEvent }) => {
        if (props.choices.includes(nativeEvent.event)) props.onMove(nativeEvent.event);
      }}
    >
      {row}
    </Menu>
  );
}

function SourceThreadRow(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly onOpen: (threadId: ThreadId) => void;
}) {
  const gt = useGT();
  // The shell may leave the thread out; the chat route opens it either way.
  const thread = useQuietThreadShell(scopeThreadRef(props.environmentId, props.threadId));
  return (
    <DetailRow label={gt`Source thread`} onPress={() => props.onOpen(props.threadId)} chevron>
      <DetailValue className="text-primary-text">{thread?.title || gt`Open chat`}</DetailValue>
    </DetailRow>
  );
}

/** The linked computer the task's newest run works on. */
function RunsOnRow(props: {
  readonly environmentId: EnvironmentId;
  readonly computerId: EnvironmentId;
}) {
  const gt = useGT();
  const linked = useLinkedEnvironments(props.environmentId, [props.computerId]);
  const offered = offersLinkedEnvironments(useServerConfigs().get(props.environmentId));
  const names = useEnvironmentQuery(
    offered ? peerLinkEnvironment.names({ environmentId: props.environmentId, input: {} }) : null,
  );
  // The link may be gone while this app still has its own connection to that computer.
  const own = useEnvironments().environments.find(
    (environment) => environment.environmentId === props.computerId,
  );
  return (
    <DetailRow label={gt`Runs on`}>
      <DetailValue>
        {linked.get(props.computerId) ??
          own?.label ??
          (names.isPending ? "" : gt`Another computer`)}
      </DetailValue>
    </DetailRow>
  );
}

const ACTOR_LABELS = {
  person: msg({ context: "who changed a task: a person" })`Person`,
  "agent-run": msg("Worker run"),
  thread: msg("Chat agent"),
  server: msg({ context: "who changed a task: the Up.computer server" })`Server`,
} as const satisfies Record<TaskActor["type"], string | Msg>;

type WorkerOfRun = (runId: string) => string | null;

/** Who made a change; a worker run is named by its worker once the page's runs list it. */
function actorLabel(actor: TaskActor, workerOfRun: WorkerOfRun, resolve: MessageResolver) {
  const worker = actor.type === "agent-run" ? workerOfRun(actor.agentRunId) : null;
  return worker ?? resolve(ACTOR_LABELS[actor.type]);
}

function historyText(
  record: TaskHistoryRecord,
  worker: WorkerOfRun,
  gt: ReturnType<typeof useGT>,
  resolve: MessageResolver,
): { readonly title: string; readonly detail: string } {
  switch (record.kind) {
    case "status":
      return {
        title: `${record.from} → ${record.to}`,
        detail: actorLabel(record.actor, worker, resolve),
      };
    case "archived":
    case "unarchived": {
      const actor = actorLabel(record.actor, worker, resolve);
      return {
        title:
          record.kind === "archived"
            ? gt({ context: "history entry: the task was archived" })`Archived`
            : gt({ context: "history entry: the task was unarchived" })`Unarchived`,
        detail: record.reason ? `${actor}: ${record.reason}` : actor,
      };
    }
    case "agentNotStarted":
    case "noMatchingAgent":
      return {
        title:
          record.kind === "agentNotStarted"
            ? gt({ context: "history entry: a worker did not start" })`Didn't start`
            : gt`No worker will pick this up`,
        detail: `${record.agentName ?? resolve(ACTOR_LABELS.server)}: ${record.reason}`,
      };
  }
}

function TaskHistorySection(props: {
  readonly records: readonly TaskHistoryRecord[] | null;
  readonly workerOfRun: WorkerOfRun;
}) {
  const gt = useGT();
  const messages = useMessages();
  return (
    <TaskPageSection title={gt`History`} count={props.records?.length}>
      {props.records === null ? (
        <Text className="px-1 text-base text-foreground-muted">
          {gt`Couldn't load the history.`}
        </Text>
      ) : props.records.length === 0 ? (
        <Text className="px-1 text-base text-foreground-muted">
          {gt`No status changes recorded yet.`}
        </Text>
      ) : (
        <GroupedCard>
          {props.records.map((record) => {
            const text = historyText(record, props.workerOfRun, gt, messages);
            return (
              <View key={record.id} className="gap-0.5 px-4 py-2.5">
                <View className="flex-row items-baseline gap-3">
                  <Text className="min-w-0 flex-1 text-base text-foreground" numberOfLines={2}>
                    {text.title}
                  </Text>
                  <Text className="shrink-0 text-sm text-foreground-tertiary">
                    {formatCompactRelativeTime(record.at, messages)}
                  </Text>
                </View>
                <Text selectable className="text-sm text-foreground-muted">
                  {text.detail}
                </Text>
              </View>
            );
          })}
        </GroupedCard>
      )}
    </TaskPageSection>
  );
}
