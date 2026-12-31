import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import type { EnvironmentThreadSearchMatch } from "@t3tools/client-runtime/state/thread-search";
import { canMarkThreadUnread } from "@t3tools/client-runtime/state/thread-selection";
import { resolveThreadProjectIconStack } from "@t3tools/client-runtime/thread-project-icons";
import type { SidebarRowLayout } from "@t3tools/client-runtime/thread-row-layout";
import { threadChipCopyTarget } from "@t3tools/client-runtime/thread-reference";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import type { ProjectIconColor } from "@t3tools/contracts/project";
import type { SnoozePresetSetting } from "@t3tools/contracts/settings";
import { StackActions, useNavigation } from "@react-navigation/native";
import { part, plural, useGT, useMessages } from "gt-react-native";
import { memo, useState, type ComponentProps } from "react";
import { useWindowDimensions, View } from "react-native";
import type { SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";

import { ProjectFavicon } from "../../../components/ProjectFavicon";
import { providerInstanceNameLabel } from "../../../components/ProviderIcon";
import { AppText as Text } from "../../../components/ui/AppText";
import * as Dialog from "../../../components/ui/Dialog";
import { Menu } from "../../../components/ui/Menu";
import { RowPressable } from "../../../components/ui/RowPressable";
import { useControlTheme } from "../../../components/ui/useControlTheme";
import { cn } from "../../../lib/cn";
import { copyTextWithHaptic } from "../../../lib/copyTextWithHaptic";
import { copyThreadReference } from "../../../lib/copyThreadReference";
import { scopedProjectKey } from "../../../lib/scopedEntities";
import { useEnvironmentScope } from "../../../state/session";
import type { ThreadListProvider } from "../../../state/thread-list-environments";
import {
  resolveThreadPrBadgeAction,
  type ThreadPrPresentation,
} from "../../../state/thread-pr-presentation";
import { threadEnvironment } from "../../../state/threads";
import { useAtomCommand } from "../../../state/use-atom-command";
import { useThreadPr } from "../../../state/use-thread-pr";
import { openSettings } from "../../settings/settings-navigation";
import { ThreadRunCountNumbers, useThreadRunCounts } from "../../tasks/ThreadRunCounts";
import { CustomSnoozeSheet } from "../../threads/CustomSnoozeSheet";
import {
  addThreadToNewGroup,
  joinThreadGroup,
  removeThreadFromGroup,
} from "../../threads/threadGroupActions";
import { ThreadGroupTint } from "../../threads/ThreadGroupEditSheet";
import {
  ThreadGroupRail,
  useThreadRowMetrics,
  type ThreadRowItemContent,
} from "../../threads/thread-list-items";
import {
  selectedThreadRowColors,
  THREAD_LIST_GROUP_INSETS,
} from "../../threads/thread-list-row-appearance";
import type { ThreadRowProviderInstance } from "../../threads/thread-provider-instance";
import { ThreadSearchMatchExcerpt } from "../../threads/thread-search-match";
import {
  type ThreadListVariant,
  type ThreadSwipePreferences,
  resolveThreadListSwipeActions,
  resolveThreadListProviderStack,
  resolveThreadListSnoozeMenuSelection,
  resolveThreadListSnoozePresets,
} from "@t3tools/client-runtime/state/thread-list";
import {
  canTurnThreadIntoProject,
  turnThreadIntoProject,
} from "../../threads/turnThreadIntoProject";
import { useCanShareWithGuest } from "../../threads/useCanShareWithGuest";
import { useSwipeRowDormant } from "../swipe-row-activation";
import { canSnooze } from "@t3tools/client-runtime/state/thread-settled";
import { useSnoozeMenuItems, useThreadSwipeButtons } from "../useThreadSwipeButtons";
import { ThreadSwipeable, type ThreadSwipeAccessibility } from "../thread-swipe-actions";
import { threadCanArchive } from "../threadArchive";
import { NoProjectIcon } from "./NoProjectIcon";
import { SidebarRowLines } from "./SidebarRowLines";
import { sidebarRowLayoutHasItem } from "./sidebarRowLayout";
import { useSelectedRowColor, useSidebarSurface } from "./sidebarSurface";
import { sidebarThreadMenuActions } from "./sidebarThreadMenu";
import { sidebarThreadStatusWord } from "./sidebarThreadStatus";

/** The `mx-2` around a row on the iOS sidebar. */
const SIDEBAR_ROW_MARGIN = 8;

export interface SidebarThreadRowActions {
  readonly onSelect: (thread: EnvironmentThreadShell) => void;
  readonly onSettle: (thread: EnvironmentThreadShell) => void;
  readonly onUnsettle: (thread: EnvironmentThreadShell) => void;
  readonly onArchive: (thread: EnvironmentThreadShell) => void;
  readonly onDelete: (thread: EnvironmentThreadShell) => void;
  readonly onRename: (thread: EnvironmentThreadShell) => void;
  readonly onRegenerateTitle: (thread: EnvironmentThreadShell) => void;
  readonly onPin: (thread: EnvironmentThreadShell) => void;
  readonly onUnpin: (thread: EnvironmentThreadShell) => void;
  readonly onSnooze: (thread: EnvironmentThreadShell, snoozedUntil: string) => void;
  readonly onUnsnooze: (thread: EnvironmentThreadShell) => void;
  readonly onNewThreadOnBranch: (thread: EnvironmentThreadShell) => void;
  /** Picks the thread's project in the Projects group, or null for All projects. */
  readonly onFilterProject: (thread: EnvironmentThreadShell | null) => void;
}

export interface SidebarThreadRowSurfaceProps {
  readonly thread: EnvironmentThreadShell;
  readonly project: EnvironmentProject | null;
  readonly projectDisplayName: string | null;
  readonly projectByKey: ReadonlyMap<string, EnvironmentProject>;
  readonly projectIconFallbacks?: ReadonlyArray<EnvironmentProject> | undefined;
  readonly scratchWorkspaceRoot: string | undefined;
  readonly rowLayout: SidebarRowLayout;
  readonly timeLabel: string;
  readonly runCounts: ReturnType<typeof useThreadRunCounts>;
  readonly snoozed: boolean;
  readonly projectFiltered: boolean;
  readonly selected: boolean;
  /** Listed under a thread group's heading, so the group's line runs beside it. */
  readonly grouped?: boolean | undefined;
  readonly groupColor?: ProjectIconColor | undefined;
  /** The last row its group's heading lists. */
  readonly groupEnd?: boolean | undefined;
  /** Its group holds the open thread. */
  readonly groupActive?: boolean | undefined;
  /** Paint the grouped-card color instead of the screen, for rows inside a Settings card. */
  readonly onGroupedCard?: boolean | undefined;
  readonly providers: ReadonlyArray<ThreadListProvider> | undefined;
  readonly providerInstance: ThreadRowProviderInstance | null;
  readonly environmentLabel: string | null;
  readonly environmentMachine: EnvironmentMachineKind | undefined;
  readonly pr: ThreadPrPresentation | null;
  readonly onOpenPullRequests?: (() => void) | undefined;
  readonly onOpenIssues?: (() => void) | undefined;
  readonly searchMatch?: EnvironmentThreadSearchMatch | undefined;
  readonly searchQuery?: string | undefined;
  readonly swipeAccessibility?: ThreadSwipeAccessibility | undefined;
  readonly track?: ComponentProps<typeof RowPressable>["track"];
  readonly onPress: () => void;
}

/**
 * The visual card of a phone thread row, shared by the live Chats list (`SidebarThreadRow`) and
 * Settings › Thread rows (`SidebarThreadRowPreview`) so the preview can never drift from real rows.
 */
export function SidebarThreadRowSurface(props: SidebarThreadRowSurfaceProps) {
  const gt = useGT();
  const m = useMessages();
  const metrics = useThreadRowMetrics();
  const { colors } = useControlTheme();
  const sidebar = useSidebarSurface();
  const selectedColor = useSelectedRowColor();
  const { thread } = props;

  const status = sidebarThreadStatusWord(thread);
  const statusLabel = status ? m(status.label) : null;
  const projectIcons = props.projectFiltered
    ? null
    : resolveThreadProjectIconStack({
        thread,
        ownProject: props.project,
        projectById: (projectId) =>
          props.projectByKey.get(scopedProjectKey(thread.environmentId, projectId as ProjectId)),
        isScratchProject: (candidate) => isScratchProject(candidate, props.scratchWorkspaceRoot),
      });
  const hasProjectIcon =
    projectIcons !== null &&
    (projectIcons.showScratchIcon || projectIcons.visibleProjects.length > 0);
  const projectName =
    props.project && !isScratchProject(props.project, props.scratchWorkspaceRoot)
      ? props.project.title
      : null;

  const provider = props.providers?.find(
    (candidate) =>
      candidate.instanceId ===
      (thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId),
  );
  const providerStack = resolveThreadListProviderStack(thread, props.providers);
  const providerIconUrl = provider?.iconUrl;
  const providerNameLabel = props.providerInstance
    ? providerInstanceNameLabel({
        provider: props.providerInstance.driverKind,
        iconUrl: providerIconUrl,
        displayName: props.providerInstance.displayName,
        showBadge: props.providerInstance.showBadge,
      })
    : null;

  const firstIssue = thread.issues?.[0];
  const issueCount = thread.issues?.length ?? 0;
  const issueBadgeLabel =
    issueCount === 1 && firstIssue
      ? gt`Open issue ${{ key: firstIssue.displayKey }}`
      : issueCount > 1
        ? gt`${plural(
            { count: issueCount },
            {
              one: part`${{ count: issueCount }} linked issue`,
              other: part`${{ count: issueCount }} linked issues`,
            },
          )}`
        : null;
  const prBadgeLabel = props.pr ? resolveThreadPrBadgeAction(props.pr, m).accessibilityLabel : null;

  const foreground = props.selected
    ? selectedThreadRowColors.foregroundClassName
    : "text-foreground";
  const muted = props.selected
    ? selectedThreadRowColors.mutedForegroundClassName
    : "text-foreground-tertiary";
  const iconTone = props.selected
    ? selectedThreadRowColors.mutedIconTintClassName
    : "accent-foreground-tertiary";
  const providerSurfaceColor = props.selected
    ? (selectedColor ?? colors["--color-thread-selected"])
    : colors[
        sidebar ? "--color-drawer" : props.onGroupedCard ? "--color-grouped-card" : "--color-screen"
      ];

  const itemContent: ThreadRowItemContent = {
    environmentId: thread.environmentId,
    title: thread.title,
    titleClassName: cn("text-base", foreground),
    project: props.project,
    projectDisplayName: props.projectDisplayName,
    projectIconFallbacks: props.projectIconFallbacks,
    branch: thread.branch,
    isWorktree: Boolean(thread.worktreePath?.trim()),
    issues: thread.issues,
    issueAction:
      props.onOpenIssues && issueBadgeLabel
        ? { label: issueBadgeLabel, onPress: props.onOpenIssues }
        : null,
    pr: props.pr,
    pullRequestAction:
      props.onOpenPullRequests && prBadgeLabel
        ? { label: prBadgeLabel, onPress: props.onOpenPullRequests }
        : null,
    environmentLabel: props.environmentLabel,
    environmentMachine: props.environmentMachine,
    agents: props.providerInstance
      ? {
          instance: props.providerInstance,
          iconUrl: providerIconUrl,
          nameLabel: providerNameLabel,
          earlier: providerStack.slice(0, -1),
        }
      : null,
    subagents: thread.runningSubagentCount ?? 0,
    timeLabel: props.timeLabel,
    metrics,
    tone: {
      text: muted,
      icon: iconTone,
      mutedIcon: "accent-foreground-muted",
      time: muted,
      providerSurfaceColor,
    },
  };

  // Upstream's group line, tint and heading expect rows inset only on Android; ours are inset
  // only in the iOS sidebar.
  const groupInset = sidebar ? -SIDEBAR_ROW_MARGIN : THREAD_LIST_GROUP_INSETS.marginLeft;
  const hasRunCounts = props.runCounts.length > 0 && !props.snoozed;
  const accessibilityActions = [
    ...(props.swipeAccessibility?.accessibilityActions ?? []),
    ...(props.onOpenPullRequests && prBadgeLabel
      ? [{ name: "openPullRequests", label: prBadgeLabel }]
      : []),
    ...(props.onOpenIssues && issueBadgeLabel
      ? [{ name: "openIssues", label: issueBadgeLabel }]
      : []),
  ];

  return (
    <RowPressable
      interactionClassName={sidebar ? "bg-thread-hover" : "bg-row-hover"}
      interactionOpacity={props.selected ? 0 : 1}
      className={
        sidebar
          ? cn("mx-2 rounded-xl", !props.selected && "bg-drawer")
          : props.selected
            ? cn(!selectedColor && "bg-thread-selected")
            : props.onGroupedCard
              ? "bg-grouped-card"
              : "bg-screen"
      }
      style={{
        ...(props.selected && selectedColor ? { backgroundColor: selectedColor } : {}),
        ...(props.grouped ? { paddingLeft: metrics.projectIconSize + 8 } : {}),
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: props.selected }}
      accessibilityLabel={[
        statusLabel,
        thread.title,
        hasRunCounts
          ? gt`Runs: ${{ counts: props.runCounts.map((count) => `${count.label} ${count.count}`).join(", ") }}`
          : props.timeLabel,
        props.searchMatch?.snippet,
      ]
        .filter(Boolean)
        .join(", ")}
      accessibilityActions={accessibilityActions.length > 0 ? accessibilityActions : undefined}
      onAccessibilityAction={
        accessibilityActions.length > 0
          ? (event) => {
              props.swipeAccessibility?.onAccessibilityAction(event);
              if (event.nativeEvent.actionName === "openPullRequests") {
                props.onOpenPullRequests?.();
              }
              if (event.nativeEvent.actionName === "openIssues") {
                props.onOpenIssues?.();
              }
            }
          : undefined
      }
      track={props.track}
      onPress={props.onPress}
    >
      {props.grouped ? (
        <View
          pointerEvents="none"
          className="absolute inset-y-0"
          style={{ left: groupInset, right: groupInset }}
        >
          {props.groupColor ? (
            <ThreadGroupTint color={props.groupColor} end={props.groupEnd === true} />
          ) : null}
          <ThreadGroupRail
            end={props.groupEnd === true}
            active={props.groupActive === true}
            sidebarPane={sidebar !== null}
          />
        </View>
      ) : null}
      <SidebarRowLines
        layout={props.rowLayout}
        sidebar={Boolean(sidebar)}
        selected={props.selected}
        foregroundClassName={foreground}
        mutedClassName={muted}
        title={thread.title}
        titleDimmed={thread.titleRegeneration != null}
        statusWord={
          status && statusLabel ? { label: statusLabel, className: status.className } : null
        }
        hasProjectIcon={hasProjectIcon}
        projectIconCount={
          projectIcons === null || projectIcons.showScratchIcon
            ? 1
            : projectIcons.visibleProjects.length
        }
        renderProjectIcon={(size) =>
          projectIcons === null ? null : projectIcons.showScratchIcon ? (
            <NoProjectIcon size={size} />
          ) : projectIcons.visibleProjects.length > 0 ? (
            <View className="flex-row items-center gap-0.5" accessibilityElementsHidden>
              {projectIcons.visibleProjects.map((project) => (
                <ProjectFavicon
                  key={project.id}
                  environmentId={project.environmentId}
                  faviconPath={project.faviconPath}
                  projectIcon={project.projectIcon}
                  size={size}
                  projectTitle={project.title}
                  workspaceRoot={project.workspaceRoot}
                  fallbackProjects={
                    project.id === props.project?.id ? (props.projectIconFallbacks ?? []) : []
                  }
                />
              ))}
            </View>
          ) : null
        }
        projectName={projectName}
        hasTime={hasRunCounts || props.timeLabel.length > 0}
        renderTime={(onTitleLine) =>
          hasRunCounts ? (
            <ThreadRunCountNumbers
              counts={props.runCounts}
              colorClassName={props.selected ? foreground : undefined}
              textClassName={onTitleLine ? "text-base" : "text-xs"}
            />
          ) : (
            <Text className={cn(onTitleLine ? "text-base" : "text-xs", "tabular-nums", muted)}>
              {props.timeLabel}
            </Text>
          )
        }
        itemContent={itemContent}
        belowTitle={
          props.searchMatch ? (
            <ThreadSearchMatchExcerpt
              sidebar={sidebar !== null}
              match={props.searchMatch}
              query={props.searchQuery ?? ""}
              selected={props.selected}
            />
          ) : null
        }
      />
    </RowPressable>
  );
}

/**
 * A thread row of the Chats list: rendered from `rowLayout` (by default one clean line with
 * project icons, inline status word, title, and run counts or time). A long press opens the thread menu.
 */
export const SidebarThreadRow = memo(function SidebarThreadRow(props: {
  readonly thread: EnvironmentThreadShell;
  readonly project: EnvironmentProject | null;
  readonly projectDisplayName: string | null;
  /** Resolves the desktop's leading icons: the thread's own project, then those it links. */
  readonly projectByKey: ReadonlyMap<string, EnvironmentProject>;
  readonly projectIconFallbacks?: ReadonlyArray<EnvironmentProject> | undefined;
  readonly scratchWorkspaceRoot: string | undefined;
  readonly rowLayout: SidebarRowLayout;
  readonly providers: ReadonlyArray<ThreadListProvider> | undefined;
  readonly providerInstance: ThreadRowProviderInstance | null;
  readonly environmentLabel: string | null;
  readonly environmentMachine?: EnvironmentMachineKind | undefined;
  readonly timeLabel: string;
  readonly snoozed: boolean;
  readonly snoozeWakeLabel: string | undefined;
  readonly snoozePresetMinute: string;
  readonly snoozePresets: ReadonlyArray<SnoozePresetSetting> | undefined;
  readonly variant: ThreadListVariant;
  readonly threadSwipes: ThreadSwipePreferences;
  readonly settlementSupported: boolean;
  readonly snoozeSupported: boolean;
  readonly pinningSupported: boolean;
  readonly titleRegenerationSupported: boolean;
  /** The thread groups to offer, or null when this thread can't be grouped. */
  readonly threadGroups: ReadonlyArray<ThreadGroup> | null;
  readonly grouped: boolean;
  readonly groupColor: ProjectIconColor | undefined;
  readonly groupEnd: boolean;
  readonly groupActive: boolean;
  readonly turnIntoBotOffered: boolean;
  /** The list shows one project, so rows leave out its icons and the menu offers All projects. */
  readonly projectFiltered: boolean;
  readonly selected: boolean;
  readonly fullSwipeWidth: number | undefined;
  /** The message a search listed the thread for, which a tap opens it at. */
  readonly searchMatch: EnvironmentThreadSearchMatch | undefined;
  readonly searchQuery: string;
  readonly actions: SidebarThreadRowActions;
  readonly onOpenPullRequests: (thread: EnvironmentThreadShell, pr: ThreadPrPresentation) => void;
  readonly onSwipeableWillOpen: (methods: SwipeableMethods) => void;
  readonly onSwipeableClose: (methods: SwipeableMethods) => void;
  readonly simultaneousSwipeGesture?: ComponentProps<typeof ThreadSwipeable>["simultaneousWith"];
  readonly activationKey: string;
}) {
  const gt = useGT();
  const m = useMessages();
  const navigation = useNavigation();
  const { width: windowWidth } = useWindowDimensions();
  const { colors } = useControlTheme();
  const sidebar = useSidebarSurface();
  const { thread, actions } = props;
  const runCounts = useThreadRunCounts(thread.environmentId, thread.id);
  const showsPr = sidebarRowLayoutHasItem(props.rowLayout, "pullRequest");
  const pr = useThreadPr(showsPr ? thread : null);
  const dormant = useSwipeRowDormant(props.activationKey);
  const canOperate = useEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  const canShareWithGuest = useCanShareWithGuest(thread.environmentId);
  const markUnread = useAtomCommand(threadEnvironment.markUnread, { reportFailure: false });
  const [customSnoozeOpen, setCustomSnoozeOpen] = useState(false);
  const timeLabel =
    props.snoozed && props.snoozeWakeLabel ? m(props.snoozeWakeLabel) : m(props.timeLabel);

  const firstIssue = thread.issues?.[0];
  const issueCount = thread.issues?.length ?? 0;
  const handleOpenIssues = () => {
    if (issueCount === 1 && firstIssue) {
      navigation.dispatch(
        StackActions.push("Issue", {
          environmentId: String(thread.environmentId),
          projectId: String(firstIssue.projectId),
          tracker: firstIssue.tracker,
          host: firstIssue.host,
          scope: firstIssue.scope,
          issueKey: firstIssue.key,
        }),
      );
      return;
    }
    actions.onSelect(thread);
  };

  // The list puts its minute on a row only while the thread can snooze.
  const now = props.snoozePresetMinute;
  const swipeActions = resolveThreadListSwipeActions({
    variant: props.variant,
    settlementSupported: props.settlementSupported,
    snoozeSupported: props.snoozeSupported,
    snoozable: now !== "" && canSnooze(thread, { now }),
    snoozed: props.snoozed,
  });
  const snoozePresets = resolveThreadListSnoozePresets(
    {
      secondary: swipeActions.secondary,
      now,
      presets: props.snoozePresets,
    },
    m,
  );
  const { snoozeMenuItems, snoozePresetActions } = useSnoozeMenuItems(snoozePresets);
  const workspacePath = thread.worktreePath ?? props.project?.workspaceRoot ?? null;
  const menuActions = sidebarThreadMenuActions(
    {
      branch: thread.branch,
      settlement:
        swipeActions.primary === "settle" || swipeActions.primary === "unsettle"
          ? swipeActions.primary
          : null,
      pinned: props.pinningSupported ? thread.pinnedAt != null : null,
      snooze: props.snoozed ? "wake" : snoozePresets.length > 0 ? snoozePresetActions : null,
      regenerateTitle: props.titleRegenerationSupported
        ? thread.titleRegeneration != null
          ? "running"
          : "available"
        : null,
      markUnread: canMarkThreadUnread(thread),
      shareWithGuest: canShareWithGuest,
      filter: props.projectFiltered
        ? "all"
        : props.project && !props.project.isScratch
          ? { project: props.project.title }
          : null,
      threadGroups: props.threadGroups && {
        grouped: thread.group != null,
        joinable: props.threadGroups.filter((group) => group.id !== thread.group?.id),
      },
      turnIntoProject: canTurnThreadIntoProject(thread)
        ? { enabled: threadCanArchive(thread.runtime) }
        : null,
      turnIntoBot: props.turnIntoBotOffered,
      path: workspacePath !== null,
      archivable: threadCanArchive(thread.runtime),
    },
    m,
  );
  const handleMenu = (
    { nativeEvent }: { readonly nativeEvent: { readonly event: string } },
    displayedPresets = snoozePresets,
  ) => {
    const event = nativeEvent.event;
    if (event === "new-thread-on-branch") actions.onNewThreadOnBranch(thread);
    if (event === "pin") actions.onPin(thread);
    if (event === "unpin") actions.onUnpin(thread);
    if (event === "unsnooze") actions.onUnsnooze(thread);
    if (event === "rename") actions.onRename(thread);
    if (event === "regenerate-title") actions.onRegenerateTitle(thread);
    if (event === "mark-unread")
      void markUnread({ environmentId: thread.environmentId, input: { threadId: thread.id } });
    if (event === "share-guest")
      navigation.navigate("ThreadGuestShare", {
        environmentId: thread.environmentId,
        threadId: thread.id,
      });
    if (event === "filter-project") actions.onFilterProject(thread);
    if (event === "show-all-projects") actions.onFilterProject(null);
    if (event === "group:new") addThreadToNewGroup(thread, m);
    if (event === "group:remove") removeThreadFromGroup(thread, m);
    if (event.startsWith("group:join:"))
      joinThreadGroup(thread, event.slice("group:join:".length), m);
    if (event === "turn-into-project") void turnThreadIntoProject(thread);
    if (event === "turn-into-bot")
      navigation.navigate("BotSettings", {
        environmentId: thread.environmentId,
        threadId: thread.id,
      });
    if (event === "copy-path" && workspacePath) copyTextWithHaptic(workspacePath);
    if (event === "copy-branch" && thread.branch) copyTextWithHaptic(thread.branch);
    if (event === "copy-thread") {
      const target = threadChipCopyTarget(
        { environmentId: thread.environmentId, threadId: thread.id },
        thread.title,
        undefined,
        m,
      );
      void copyThreadReference(target).then((copied) => {
        if (!copied) Dialog.alert(target.failureTitle, gt`Try copying this thread again.`);
      });
    }
    if (event === "copy-thread-id") copyTextWithHaptic(thread.id, { target: "thread-id" });
    if (event === "project-settings")
      openSettings(navigation, "SettingsProjectOverview", {
        project: { environmentId: thread.environmentId, projectId: thread.projectId },
      });
    if (event === "settle") actions.onSettle(thread);
    if (event === "unsettle") actions.onUnsettle(thread);
    if (event === "archive") actions.onArchive(thread);
    if (event === "delete") actions.onDelete(thread);
    if (event === "snooze:custom") {
      setCustomSnoozeOpen(true);
      return;
    }
    const selection = resolveThreadListSnoozeMenuSelection({
      event,
      displayedPresets,
      now: new Date(),
      presets: props.snoozePresets,
      resolve: m,
    });
    if (selection._tag === "selected") actions.onSnooze(thread, selection.preset.snoozedUntil);
    else if (selection._tag === "expired")
      Dialog.alert(
        gt`Could not snooze thread`,
        gt`That snooze time has passed. Choose another time.`,
      );
  };

  const { buttons, primaryAction, secondaryAction } = useThreadSwipeButtons({
    thread,
    swipeActions,
    threadSwipes: props.threadSwipes,
    canOperateThread: canOperate,
    pinningSupported: props.pinningSupported,
    snoozePresetSettings: props.snoozePresets,
    snoozeMenuItems,
    snoozePresetActions,
    handleMenuAction: handleMenu,
  });
  const row = (close: () => void, accessibility?: ThreadSwipeAccessibility) => (
    <SidebarThreadRowSurface
      thread={thread}
      project={props.project}
      projectDisplayName={props.projectDisplayName}
      projectByKey={props.projectByKey}
      projectIconFallbacks={props.projectIconFallbacks}
      scratchWorkspaceRoot={props.scratchWorkspaceRoot}
      rowLayout={props.rowLayout}
      timeLabel={timeLabel}
      runCounts={runCounts}
      snoozed={props.snoozed}
      projectFiltered={props.projectFiltered}
      selected={props.selected}
      grouped={props.grouped}
      groupColor={props.groupColor}
      groupEnd={props.groupEnd}
      groupActive={props.groupActive}
      providers={props.providers}
      providerInstance={props.providerInstance}
      environmentLabel={props.environmentLabel}
      environmentMachine={props.environmentMachine}
      pr={pr}
      onOpenPullRequests={pr ? () => props.onOpenPullRequests(thread, pr) : undefined}
      onOpenIssues={issueCount > 0 ? handleOpenIssues : undefined}
      searchMatch={props.searchMatch}
      searchQuery={props.searchQuery}
      swipeAccessibility={accessibility}
      track="sidebar.thread"
      onPress={() => {
        close();
        actions.onSelect(thread);
      }}
    />
  );

  if (!canOperate) return row(() => undefined);
  const withMenu = (close: () => void, accessibility?: ThreadSwipeAccessibility) => (
    <Menu
      accessibilityLabel={thread.title}
      actions={menuActions}
      onPressAction={handleMenu}
      shouldOpenOnLongPress
      track="sidebar.thread_menu"
    >
      {row(close, accessibility)}
    </Menu>
  );

  return (
    <View collapsable={false}>
      {customSnoozeOpen ? (
        <CustomSnoozeSheet
          onClose={() => setCustomSnoozeOpen(false)}
          onSnooze={(until) => actions.onSnooze(thread, until)}
        />
      ) : null}
      {!primaryAction ? (
        withMenu(() => undefined)
      ) : (
        <ThreadSwipeable
          dormant={dormant}
          threadKey={`${thread.environmentId}:${thread.id}`}
          backgroundColor={colors[sidebar ? "--color-drawer" : "--color-screen"]}
          compactActions
          enableTrackpadSwipe
          fullSwipeAction={buttons.primary === null ? "none" : "primary"}
          fullSwipeWidth={props.fullSwipeWidth ?? windowWidth - 32}
          listAnimatesLayout
          onDelete={() => actions.onDelete(thread)}
          onSwipeableClose={props.onSwipeableClose}
          onSwipeableWillOpen={props.onSwipeableWillOpen}
          primaryAction={primaryAction}
          secondaryAction={secondaryAction}
          resetKey={`${thread.environmentId}:${thread.id}:${props.variant}:${props.snoozed}:${thread.settledAt}:${thread.unsettledAt}:${thread.pinnedAt}:${thread.snoozedUntil}:${buttons.primary}:${buttons.secondary}`}
          simultaneousWith={props.simultaneousSwipeGesture}
          threadTitle={thread.title}
        >
          {withMenu}
        </ThreadSwipeable>
      )}
    </View>
  );
});
