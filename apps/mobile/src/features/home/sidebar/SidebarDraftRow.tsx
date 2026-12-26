import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { SidebarRowLayout } from "@t3tools/client-runtime/thread-row-layout";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import { useGT } from "gt-react-native";
import { memo, type ComponentProps } from "react";
import { useWindowDimensions, View } from "react-native";
import type { SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";

import { ProjectFavicon } from "../../../components/ProjectFavicon";
import { AppText as Text } from "../../../components/ui/AppText";
import { Menu } from "../../../components/ui/Menu";
import { RowPressable } from "../../../components/ui/RowPressable";
import { useControlTheme } from "../../../components/ui/useControlTheme";
import { cn } from "../../../lib/cn";
import {
  pendingDraftBranchNeedsRefs,
  resolvePendingDraftBranch,
  type PendingDraftTask,
} from "../../../state/pending-new-tasks-model";
import { useBranches } from "../../../state/queries";
import { useThreadRowMetrics, type ThreadRowItemContent } from "../../threads/thread-list-items";
import { selectedThreadRowColors } from "../../threads/thread-list-row-appearance";
import { useNewTaskProjectDefaults } from "../../threads/use-new-task-project-defaults";
import { useSwipeRowDormant } from "../swipe-row-activation";
import { ThreadSwipeable } from "../thread-swipe-actions";
import { NoProjectIcon } from "./NoProjectIcon";
import { SidebarRowLines } from "./SidebarRowLines";
import { sidebarRowLayoutHasItem } from "./sidebarRowLayout";
import { useSelectedRowColor, useSidebarSurface } from "./sidebarSurface";

/**
 * A new chat's unsent draft rendered from `rowLayout`, among the thread rows: by default its
 * project icon, a quiet "Draft" word, the draft's text and when it was started. Swiping or a long
 * press discards it.
 */
export const SidebarDraftRow = memo(function SidebarDraftRow(props: {
  readonly draft: PendingDraftTask;
  readonly rowLayout: SidebarRowLayout;
  readonly project: EnvironmentProject | null;
  readonly projectDisplayName: string | null;
  readonly projectIconFallbacks?: ReadonlyArray<EnvironmentProject> | undefined;
  /** The draft is in no project: the computer's scratch folder. */
  readonly scratch: boolean;
  readonly environmentLabel: string | null;
  readonly environmentMachine?: EnvironmentMachineKind | undefined;
  readonly timeLabel: string;
  /** The list shows one project, so the row leaves out its icon. */
  readonly projectFiltered: boolean;
  readonly selected: boolean;
  readonly onSelect: (draft: PendingDraftTask) => void;
  readonly onDiscard: (draft: PendingDraftTask) => void;
  readonly fullSwipeWidth: number | undefined;
  readonly onSwipeableWillOpen: (methods: SwipeableMethods) => void;
  readonly onSwipeableClose: (methods: SwipeableMethods) => void;
  readonly simultaneousSwipeGesture?: ComponentProps<typeof ThreadSwipeable>["simultaneousWith"];
  readonly activationKey: string;
}) {
  const gt = useGT();
  const { width: windowWidth } = useWindowDimensions();
  const metrics = useThreadRowMetrics();
  const { colors } = useControlTheme();
  const sidebar = useSidebarSurface();
  const selectedColor = useSelectedRowColor();
  const dormant = useSwipeRowDormant(props.activationKey);
  const { draft, project } = props;
  const showsBranch = sidebarRowLayoutHasItem(props.rowLayout, "branch");
  const projectCwd = project?.workspaceRoot || null;
  const projectDefaults = useNewTaskProjectDefaults(showsBranch ? project : null);
  const draftDefaults = {
    canChooseWorkspace: !projectDefaults.isScratch,
    defaultMode: projectDefaults.defaultWorkspaceMode,
    defaultModeSettled: projectDefaults.defaultWorkspaceModeSettled,
  };
  const draftBranchRefs = useBranches({
    environmentId: draft.environmentId,
    cwd: showsBranch && pendingDraftBranchNeedsRefs(draft.draft, draftDefaults) ? projectCwd : null,
  });
  const branch = showsBranch
    ? resolvePendingDraftBranch({
        draft: draft.draft,
        defaults: draftDefaults,
        isGitRepo: draftBranchRefs.data?.isRepo ?? true,
        branches: draftBranchRefs.data?.refs ?? [],
        projectCwd,
      })
    : null;

  const statusLabel = gt`Draft`;
  const discardLabel = gt({ context: "verb, thread action" })`Discard`;
  const foreground = props.selected
    ? selectedThreadRowColors.foregroundClassName
    : "text-foreground";
  const muted = props.selected
    ? selectedThreadRowColors.mutedForegroundClassName
    : "text-foreground-tertiary";
  const iconTone = props.selected
    ? selectedThreadRowColors.mutedIconTintClassName
    : "accent-foreground-tertiary";
  const itemContent: ThreadRowItemContent = {
    environmentId: draft.environmentId,
    title: draft.title,
    titleClassName: cn("text-base", foreground),
    project,
    projectDisplayName: props.projectDisplayName,
    projectIconFallbacks: props.projectIconFallbacks,
    branch: branch ?? null,
    isWorktree: false,
    issues: undefined,
    pr: null,
    environmentLabel: props.environmentLabel,
    environmentMachine: props.environmentMachine,
    agents: null,
    subagents: 0,
    timeLabel: props.timeLabel,
    metrics,
    tone: {
      text: muted,
      icon: iconTone,
      mutedIcon: "accent-foreground-muted",
      time: muted,
      providerSurfaceColor: colors[sidebar ? "--color-drawer" : "--color-screen"],
    },
  };
  const projectName = project && !props.scratch ? project.title : null;

  const row = (close: () => void) => (
    <RowPressable
      interactionClassName={sidebar ? "bg-thread-hover" : "bg-row-hover"}
      interactionOpacity={props.selected ? 0 : 1}
      className={
        sidebar
          ? cn("mx-2 rounded-xl", !props.selected && "bg-drawer")
          : props.selected
            ? cn(!selectedColor && "bg-thread-selected")
            : "bg-screen"
      }
      style={props.selected && selectedColor ? { backgroundColor: selectedColor } : undefined}
      accessibilityRole="button"
      accessibilityState={{ selected: props.selected }}
      accessibilityLabel={[statusLabel, draft.title, props.timeLabel].filter(Boolean).join(", ")}
      accessibilityHint={gt`Opens the draft in the new task composer. Swipe left to discard.`}
      onPress={() => {
        close();
        props.onSelect(draft);
      }}
    >
      <SidebarRowLines
        layout={props.rowLayout}
        sidebar={Boolean(sidebar)}
        selected={props.selected}
        foregroundClassName={foreground}
        mutedClassName={muted}
        title={draft.title}
        statusWord={{ label: statusLabel, className: "text-foreground-muted" }}
        hasProjectIcon={!props.projectFiltered}
        renderProjectIcon={(size) =>
          project === null || props.scratch ? (
            <NoProjectIcon size={size} />
          ) : (
            <View accessibilityElementsHidden>
              <ProjectFavicon
                environmentId={project.environmentId}
                faviconPath={project.faviconPath}
                projectIcon={project.projectIcon}
                size={size}
                projectTitle={project.title}
                workspaceRoot={project.workspaceRoot}
                fallbackProjects={props.projectIconFallbacks ?? []}
              />
            </View>
          )
        }
        projectName={projectName}
        hasTime={props.timeLabel.length > 0}
        renderTime={(onTitleLine) => (
          <Text className={cn(onTitleLine ? "text-base" : "text-xs", "tabular-nums", muted)}>
            {props.timeLabel}
          </Text>
        )}
        itemContent={itemContent}
      />
    </RowPressable>
  );

  return (
    <View collapsable={false}>
      <ThreadSwipeable
        dormant={dormant}
        threadKey={draft.key}
        backgroundColor={colors[sidebar ? "--color-drawer" : "--color-screen"]}
        compactActions
        enableTrackpadSwipe
        fullSwipeAction="primary"
        fullSwipeWidth={props.fullSwipeWidth ?? windowWidth - 32}
        listAnimatesLayout
        onDelete={() => props.onDiscard(draft)}
        onSwipeableClose={props.onSwipeableClose}
        onSwipeableWillOpen={props.onSwipeableWillOpen}
        primaryAction={{
          accessibilityLabel: gt`Discard ${{ title: draft.title }}`,
          destructive: true,
          icon: "trash",
          label: discardLabel,
          onPress: () => props.onDiscard(draft),
        }}
        secondaryAction={null}
        resetKey={draft.key}
        simultaneousWith={props.simultaneousSwipeGesture}
        threadTitle={draft.title}
      >
        {(close) => (
          <Menu
            accessibilityLabel={draft.title}
            actions={[
              {
                id: "discard",
                title: discardLabel,
                image: "trash",
                attributes: { destructive: true },
              },
            ]}
            onPressAction={({ nativeEvent }) => {
              if (nativeEvent.event === "discard") props.onDiscard(draft);
            }}
            shouldOpenOnLongPress
          >
            {row(close)}
          </Menu>
        )}
      </ThreadSwipeable>
    </View>
  );
});
