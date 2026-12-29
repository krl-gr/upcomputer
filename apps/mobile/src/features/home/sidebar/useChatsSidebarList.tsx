import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import {
  threadGroupHeadingPermissions,
  type ThreadListGroupHeading,
} from "@t3tools/client-runtime/state/thread-list";
import type { SnoozePreset } from "@t3tools/client-runtime/state/thread-settled";
import type { SidebarRowLayout } from "@t3tools/client-runtime/thread-row-layout";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { canBecomeBotChat } from "@t3tools/tasks-client/bots/bots";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import { pickableProjectGroups } from "@t3tools/client-runtime/state/project-grouping";
import type { Bot } from "@t3tools/tasks-contracts/v1";
import { useAtomValue } from "@effect/atom-react";
import { useGT, useMessages } from "gt-react-native";
import type { ComponentProps } from "react";
import { View } from "react-native";

import { AppText as Text } from "../../../components/ui/AppText";
import { scopedProjectKey, scopedThreadKey } from "../../../lib/scopedEntities";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import type { PendingNewTask } from "../../../state/pending-new-tasks-model";
import { useServerConfigs } from "../../../state/entities";
import { threadListEnvironmentsAtom } from "../../../state/presentation";
import type { ThreadPrPresentation } from "../../../state/thread-pr-presentation";
import { threadRowPermissionsAtom } from "../../../state/thread-row-permissions-atom";
import type { WorkspaceEnvironment } from "../../../state/workspaceModel";
import { useThreadGroupDestinations } from "../../thread-groups/useThreadGroupDestinations";
import { chatsBotEnvironmentIds, useBotSections } from "../../bots/botsData";
import type { BulkThreadListHandlers } from "../../threads/ThreadListSelectionBar";
import type { ThreadRowProviderInstance } from "../../threads/thread-provider-instance";
import type { ThreadListRowItem } from "../../threads/threadList";
import type { HomeListFilterMenuEnvironment } from "../home-list-filter-menu";
import { sortHomeProjectScopes, type HomeProjectScope } from "../homeThreadList";
import { ChatsSidebarGroups } from "./ChatsSidebarGroups";
import { SidebarDraftRow } from "./SidebarDraftRow";
import { SidebarGroupHeader } from "./SidebarGroupHeader";
import { SidebarPendingRow } from "./SidebarPendingRow";
import { SidebarThreadGroupHeader } from "./SidebarThreadGroupHeader";
import { SidebarThreadRow, type SidebarThreadRowActions } from "./SidebarThreadRow";
import { toggleSidebarGroup, useSidebarGroupsOpen } from "./sidebarGroupsOpen";
import { sidebarListItems, withSidebarRowTimes, type SidebarListItem } from "./sidebarListItems";
import { useNewThreadWithoutProject } from "./useNewThreadWithoutProject";

type RowProps = ComponentProps<typeof SidebarThreadRow>;

/** What the list reads from Home's props. */
export interface ChatsSidebarHomeProps {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly environments: ReadonlyArray<
    HomeListFilterMenuEnvironment & Pick<WorkspaceEnvironment, "connectionState">
  >;
  readonly searchQuery: string;
  readonly selectedEnvironmentId: EnvironmentId | null;
  readonly selectedProjectKey: string | null;
  readonly onEnvironmentChange: (environmentId: EnvironmentId | null) => void;
  readonly onProjectChange: (projectKey: string | null) => void;
  readonly onStartNewTask: () => void;
  readonly onNewThreadInProject: (project: EnvironmentProject) => void;
  readonly onArchiveThread: SidebarThreadRowActions["onArchive"];
  readonly onDeleteThread: SidebarThreadRowActions["onDelete"];
  readonly onRenameThread: SidebarThreadRowActions["onRename"];
  readonly onRegenerateThreadTitle: SidebarThreadRowActions["onRegenerateTitle"];
  readonly onPinThread: SidebarThreadRowActions["onPin"];
  readonly onUnpinThread: SidebarThreadRowActions["onUnpin"];
  readonly onSnoozeThread: SidebarThreadRowActions["onSnooze"];
  readonly onUnsnoozeThread: SidebarThreadRowActions["onUnsnooze"];
  readonly onNewThreadOnBranch: SidebarThreadRowActions["onNewThreadOnBranch"];
  readonly onSelectPendingTask: (pendingTask: PendingNewTask) => void;
  readonly onDeletePendingTask: (pendingTask: PendingNewTask) => void;
  readonly bulkActions: BulkThreadListHandlers;
  readonly onNewThreadInGroup: ComponentProps<typeof SidebarThreadGroupHeader>["onNewThread"];
}

export interface ChatsSidebarListInput {
  /** The upstream thread list, regrouped into the desktop sidebar's groups. */
  readonly items: ReadonlyArray<ThreadListRowItem>;
  /** HomeScreen's empty-list title, for the open Threads group when nothing is listed. */
  readonly emptyThreadsHint: string;
  readonly rowLayout: SidebarRowLayout;
  readonly projectScopes: ReadonlyArray<HomeProjectScope>;
  readonly projectByKey: ReadonlyMap<string, EnvironmentProject>;
  readonly projectIconFallbacksByKey: ReadonlyMap<string, ReadonlyArray<EnvironmentProject>>;
  readonly projectDisplayNameByKey: ReadonlyMap<string, string>;
  readonly environmentLabelsById: ReadonlyMap<EnvironmentId, string>;
  /** The list's clock: row times and snooze presets are read at it. */
  readonly now: string;
  readonly snoozePresetMinute: string;
  readonly resolveProviderInstance: (
    thread: EnvironmentThreadShell,
  ) => ThreadRowProviderInstance | null;
  readonly scopedProjectGroup: HomeProjectScope | null;
  readonly selectedThreadKey: string | null;
  /** The pending task open in the new task composer, as Home's pending rows mark it. */
  readonly selectedPendingKey: string | null;
  readonly onSelectThread: SidebarThreadRowActions["onSelect"];
  readonly onOpenThreadPullRequests: (
    thread: EnvironmentThreadShell,
    pr: ThreadPrPresentation,
  ) => void;
  readonly onToggleThreadGroup: (heading: ThreadListGroupHeading) => void;
  /** Each machine's snooze choices at the list's clock, for group headings. */
  readonly resolvedSnoozePresets: ReadonlyMap<EnvironmentId, ReadonlyArray<SnoozePreset>>;
  readonly selection: {
    readonly active: boolean;
    readonly keys: ReadonlySet<string>;
    readonly onStart: (thread: EnvironmentThreadShell) => void;
    readonly onToggle: (thread: EnvironmentThreadShell) => void;
  };
  readonly swipe: Pick<
    RowProps,
    "fullSwipeWidth" | "onSwipeableClose" | "onSwipeableWillOpen" | "simultaneousSwipeGesture"
  >;
}

/**
 * The Chats list as the desktop sidebar: the rows it renders, the group headers and thread rows
 * it draws itself, and the groups above the rows.
 */
export function useChatsSidebarList(home: ChatsSidebarHomeProps, input: ChatsSidebarListInput) {
  const gt = useGT();
  const messages = useMessages();
  const groupsOpen = useSidebarGroupsOpen();
  const newThreadWithoutProject = useNewThreadWithoutProject(
    home.selectedEnvironmentId,
    home.onStartNewTask,
  );
  const environmentsState = useAtomValue(threadListEnvironmentsAtom);
  const serverConfigs = useServerConfigs();
  const rowPermissions = useAtomValue(threadRowPermissionsAtom);
  const destinationsOf = useThreadGroupDestinations(home.threads);
  const botEnvironmentIds = chatsBotEnvironmentIds(home.environments, home.selectedEnvironmentId);
  const botSections = useBotSections(botEnvironmentIds);
  const botsByEnvironment = new Map<EnvironmentId, ReadonlyArray<Bot>>(
    botSections.flatMap((section) =>
      section.state === "ready" ? [[section.environmentId, section.bots] as const] : [],
    ),
  );
  const listData: ReadonlyArray<SidebarListItem> = sidebarListItems(
    withSidebarRowTimes(input.items, {
      nowMs: Date.parse(input.now),
      snoozePresetMinute: input.snoozePresetMinute,
      resolve: messages,
    }),
    groupsOpen,
    input.emptyThreadsHint,
  );
  const pickableProjects = pickableProjectGroups(
    sortHomeProjectScopes({
      scopes: input.projectScopes,
      threads: home.threads,
      pendingTasks: [],
      projectSortOrder: "updated_at",
    }),
  );
  const projectOf = (environmentId: EnvironmentId, projectId: ProjectId) =>
    input.projectByKey.get(scopedProjectKey(environmentId, projectId)) ?? null;
  const actions: SidebarThreadRowActions = {
    onSelect: input.onSelectThread,
    onArchive: home.onArchiveThread,
    onDelete: home.onDeleteThread,
    onRename: home.onRenameThread,
    onRegenerateTitle: home.onRegenerateThreadTitle,
    onPin: home.onPinThread,
    onUnpin: home.onUnpinThread,
    onSnooze: home.onSnoozeThread,
    onUnsnooze: home.onUnsnoozeThread,
    onNewThreadOnBranch: home.onNewThreadOnBranch,
    onFilterProject: (thread) =>
      home.onProjectChange(
        thread === null
          ? null
          : (pickableProjects.find((scope) =>
              scope.projectRefs.some(
                (ref) =>
                  ref.environmentId === thread.environmentId && ref.projectId === thread.projectId,
              ),
            )?.key ?? null),
      ),
  };

  const renderItem = (item: SidebarListItem) => {
    if (item.type === "sidebar-group") {
      const header = (
        <SidebarGroupHeader
          title={item.group === "pinned" ? gt`Pinned` : gt`Threads`}
          open={item.open}
          onToggle={() => toggleSidebarGroup(item.group)}
          action={
            item.group === "threads"
              ? {
                  icon: "compose-note",
                  label: gt`New thread`,
                  onPress: () => void newThreadWithoutProject(),
                  track: "new_thread",
                }
              : undefined
          }
        />
      );
      if (item.emptyHint === null || !item.open) return header;
      return (
        <View>
          {header}
          <Text className="px-5 py-2 text-sm text-foreground-muted">{item.emptyHint}</Text>
        </View>
      );
    }
    if (item.type === "list-pending") {
      const pendingTask = item.pendingTask;
      const scopeKey = scopedProjectKey(pendingTask.environmentId, pendingTask.projectId);
      const project = projectOf(pendingTask.environmentId, pendingTask.projectId);
      const scratch =
        project !== null &&
        isScratchProject(
          project,
          serverConfigs.get(pendingTask.environmentId)?.scratchWorkspaceRoot,
        );
      const environmentLabel =
        input.environmentLabelsById.size > 1
          ? (input.environmentLabelsById.get(pendingTask.environmentId) ?? null)
          : null;
      const environmentMachine = environmentsState.machineByEnvironmentId.get(
        pendingTask.environmentId,
      );
      if (pendingTask.kind === "draft") {
        return (
          <SidebarDraftRow
            draft={pendingTask}
            rowLayout={input.rowLayout}
            project={project}
            projectDisplayName={input.projectDisplayNameByKey.get(scopeKey) ?? null}
            projectIconFallbacks={input.projectIconFallbacksByKey.get(scopeKey)}
            scratch={scratch}
            environmentLabel={environmentLabel}
            environmentMachine={environmentMachine}
            timeLabel={formatCompactRelativeTime(pendingTask.createdAt, messages)}
            projectFiltered={input.scopedProjectGroup !== null}
            selected={pendingTask.key === input.selectedPendingKey}
            onSelect={home.onSelectPendingTask}
            onDiscard={home.onDeletePendingTask}
            {...input.swipe}
            activationKey={item.key}
          />
        );
      }
      return (
        <SidebarPendingRow
          pendingTask={pendingTask}
          rowLayout={input.rowLayout}
          project={project}
          projectDisplayName={input.projectDisplayNameByKey.get(scopeKey) ?? null}
          projectIconFallbacks={input.projectIconFallbacksByKey.get(scopeKey)}
          scratch={scratch}
          environmentLabel={environmentLabel}
          environmentMachine={environmentMachine}
          timeLabel={formatCompactRelativeTime(pendingTask.createdAt, messages)}
          projectFiltered={input.scopedProjectGroup !== null}
          selected={
            pendingTask.key === input.selectedPendingKey ||
            scopedThreadKey(pendingTask.environmentId, pendingTask.message.threadId) ===
              input.selectedThreadKey
          }
          showPendingDivider={item.showPendingDivider}
          onSelect={home.onSelectPendingTask}
          onDelete={home.onDeletePendingTask}
          {...input.swipe}
          activationKey={item.key}
        />
      );
    }
    if (item.type === "list-group") {
      const { heading } = item;
      const machine = heading.environmentIds[0]!;
      return (
        <SidebarThreadGroupHeader
          heading={heading}
          sharedWakeLabelText={item.sharedWakeLabelText}
          {...threadGroupHeadingPermissions({
            heading,
            canOperate: (id) => rowPermissions.get(id)?.canOperateThread === true,
            canTriage: (id) => {
              const permissions = rowPermissions.get(id);
              return permissions?.canOperateThread === true || permissions?.triageOnly === true;
            },
            pinningEnvironmentIds: environmentsState.pinningEnvironmentIds,
            settlementEnvironmentIds: environmentsState.settlementEnvironmentIds,
            snoozeEnvironmentIds: environmentsState.snoozeEnvironmentIds,
          })}
          snoozePresets={input.resolvedSnoozePresets.get(machine)}
          snoozePresetSettings={environmentsState.snoozePresetsByEnvironmentId.get(machine)}
          destinations={destinationsOf(heading.group.id)}
          actions={home.bulkActions}
          onToggle={input.onToggleThreadGroup}
          onNewThread={home.onNewThreadInGroup}
        />
      );
    }
    if (item.type !== "list-thread") return null;
    const thread = item.item.thread;
    const scopeKey = scopedProjectKey(thread.environmentId, thread.projectId);
    const bots = botsByEnvironment.get(thread.environmentId);
    const threadKey = scopedThreadKey(thread.environmentId, thread.id);
    return (
      <SidebarThreadRow
        thread={thread}
        project={projectOf(thread.environmentId, thread.projectId)}
        projectDisplayName={input.projectDisplayNameByKey.get(scopeKey) ?? null}
        projectByKey={input.projectByKey}
        projectIconFallbacks={input.projectIconFallbacksByKey.get(scopeKey)}
        scratchWorkspaceRoot={serverConfigs.get(thread.environmentId)?.scratchWorkspaceRoot}
        rowLayout={input.rowLayout}
        providers={environmentsState.providersByEnvironmentId.get(thread.environmentId)}
        providerInstance={input.resolveProviderInstance(thread)}
        environmentLabel={
          input.environmentLabelsById.size > 1
            ? (input.environmentLabelsById.get(thread.environmentId) ?? null)
            : null
        }
        environmentMachine={environmentsState.machineByEnvironmentId.get(thread.environmentId)}
        timeLabel={item.timeLabel}
        snoozed={item.item.snoozed}
        snoozeWakeLabel={item.snoozeWakeLabelText}
        snoozePresetMinute={item.snoozePresetMinute ?? input.snoozePresetMinute}
        snoozePresets={environmentsState.snoozePresetsByEnvironmentId.get(thread.environmentId)}
        snoozeSupported={environmentsState.snoozeEnvironmentIds.has(thread.environmentId)}
        pinningSupported={environmentsState.pinningEnvironmentIds.has(thread.environmentId)}
        titleRegenerationSupported={environmentsState.titleRegenerationEnvironmentIds.has(
          thread.environmentId,
        )}
        turnIntoBotOffered={bots !== undefined && canBecomeBotChat(thread, bots)}
        projectFiltered={input.scopedProjectGroup !== null}
        selected={threadKey === input.selectedThreadKey}
        groupColor={item.item.outline?.color}
        groupEnd={item.item.groupEnd}
        canGroupThreads={rowPermissions.get(thread.environmentId)?.canGroupThreads === true}
        selectionMode={input.selection.active}
        checked={input.selection.keys.has(threadKey)}
        onStartSelection={input.selection.onStart}
        onToggleSelection={input.selection.onToggle}
        actions={actions}
        onOpenPullRequests={input.onOpenThreadPullRequests}
        {...input.swipe}
        activationKey={item.key}
      />
    );
  };

  const header = (
    <ChatsSidebarGroups
      computers={home.environments.map((environment) => ({
        environmentId: environment.environmentId,
        label: environment.label,
        connected: environment.connectionState === "connected",
        machine: environmentsState.machineByEnvironmentId.get(environment.environmentId),
      }))}
      selectedEnvironmentId={home.selectedEnvironmentId}
      onEnvironmentChange={home.onEnvironmentChange}
      projects={pickableProjects.map((scope) => {
        const ref = scope.projectRefs[0];
        return {
          key: scope.key,
          label: scope.title,
          project: ref ? projectOf(ref.environmentId, ref.projectId) : null,
        };
      })}
      selectedProjectKey={home.selectedProjectKey}
      onProjectChange={home.onProjectChange}
      onNewChat={home.onNewThreadInProject}
      botEnvironmentIds={botEnvironmentIds}
      botProjectRefs={input.scopedProjectGroup?.projectRefs ?? null}
      query={home.searchQuery}
    />
  );

  return { listData, renderItem, header } as const;
}
