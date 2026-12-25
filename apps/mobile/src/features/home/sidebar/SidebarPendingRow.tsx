import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { SidebarRowLayout } from "@t3tools/client-runtime/thread-row-layout";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react-native";
import { memo, type ComponentProps } from "react";
import { useWindowDimensions, View } from "react-native";
import type { SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";

import { ProjectFavicon } from "../../../components/ProjectFavicon";
import { AppText as Text } from "../../../components/ui/AppText";
import { Menu } from "../../../components/ui/Menu";
import { RowPressable } from "../../../components/ui/RowPressable";
import { useControlTheme } from "../../../components/ui/useControlTheme";
import { cn } from "../../../lib/cn";
import type { PendingQueuedTask } from "../../../state/pending-new-tasks-model";
import { useThreadRowMetrics, type ThreadRowItemContent } from "../../threads/thread-list-items";
import { selectedThreadRowColors } from "../../threads/thread-list-row-appearance";
import { useSwipeRowDormant } from "../swipe-row-activation";
import { ThreadSwipeable } from "../thread-swipe-actions";
import { NoProjectIcon } from "./NoProjectIcon";
import { SidebarRowLines } from "./SidebarRowLines";
import { useSelectedRowColor, useSidebarSurface } from "./sidebarSurface";

/**
 * A queued task waiting to send on reconnect, drawn as our phone card from `rowLayout` so it
 * matches thread and draft cards instead of falling back to upstream's row.
 */
export const SidebarPendingRow = memo(function SidebarPendingRow(props: {
  readonly pendingTask: PendingQueuedTask;
  readonly rowLayout: SidebarRowLayout;
  readonly project: EnvironmentProject | null;
  readonly projectDisplayName: string | null;
  readonly projectIconFallbacks?: ReadonlyArray<EnvironmentProject> | undefined;
  readonly scratch: boolean;
  readonly environmentLabel: string | null;
  readonly environmentMachine?: EnvironmentMachineKind | undefined;
  readonly timeLabel: string;
  readonly projectFiltered: boolean;
  readonly selected: boolean;
  readonly showPendingDivider: boolean;
  readonly onSelect: (pendingTask: PendingQueuedTask) => void;
  readonly onDelete: (pendingTask: PendingQueuedTask) => void;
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
  const { pendingTask, project } = props;
  const deleteLabel = gt({ context: "verb, thread action" })`Delete`;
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
    environmentId: pendingTask.environmentId,
    title: pendingTask.title,
    titleClassName: cn("text-base", foreground),
    project,
    projectDisplayName: props.projectDisplayName,
    projectIconFallbacks: props.projectIconFallbacks,
    branch: pendingTask.branch,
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
  const projectName =
    project && !props.scratch ? project.title : (pendingTask.projectTitle ?? null);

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
      accessibilityLabel={pendingTask.title}
      accessibilityHint={gt`Sends when the environment reconnects. Opens the task for editing. Swipe left to delete.`}
      onPress={() => {
        close();
        props.onSelect(pendingTask);
      }}
    >
      <SidebarRowLines
        layout={props.rowLayout}
        sidebar={Boolean(sidebar)}
        selected={props.selected}
        foregroundClassName={foreground}
        mutedClassName={muted}
        title={pendingTask.title}
        statusWord={null}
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
        belowTitle={
          <Text className={cn("text-xs", muted)}>
            <T>Sends on reconnect</T>
          </Text>
        }
      />
    </RowPressable>
  );

  return (
    <>
      {props.showPendingDivider ? (
        <View
          className={cn("mb-1.5 mt-4 flex-row items-center gap-2.5", sidebar ? "px-3" : "px-5")}
        >
          <Text
            className={cn(
              "text-xs font-t3-medium",
              sidebar ? "text-drawer-foreground-muted" : "text-foreground-tertiary",
            )}
          >
            {gt({ context: "section of tasks not yet sent" })`Unsent`}
          </Text>
          <View className={cn("h-px flex-1", sidebar ? "bg-drawer-border" : "bg-border")} />
        </View>
      ) : null}
      <View collapsable={false}>
        <ThreadSwipeable
          dormant={dormant}
          threadKey={pendingTask.key}
          backgroundColor={colors[sidebar ? "--color-drawer" : "--color-screen"]}
          compactActions
          enableTrackpadSwipe
          fullSwipeAction="primary"
          fullSwipeWidth={props.fullSwipeWidth ?? windowWidth - 32}
          listAnimatesLayout
          onDelete={() => props.onDelete(pendingTask)}
          onSwipeableClose={props.onSwipeableClose}
          onSwipeableWillOpen={props.onSwipeableWillOpen}
          primaryAction={{
            accessibilityLabel: gt`Delete ${{ title: pendingTask.title }}`,
            destructive: true,
            icon: "trash",
            label: deleteLabel,
            onPress: () => props.onDelete(pendingTask),
          }}
          secondaryAction={null}
          resetKey={pendingTask.key}
          simultaneousWith={props.simultaneousSwipeGesture}
          threadTitle={pendingTask.title}
        >
          {(close) => (
            <Menu
              accessibilityLabel={pendingTask.title}
              actions={[
                {
                  id: "delete",
                  title: deleteLabel,
                  image: "trash",
                  attributes: { destructive: true },
                },
              ]}
              onPressAction={({ nativeEvent }) => {
                if (nativeEvent.event === "delete") props.onDelete(pendingTask);
              }}
              shouldOpenOnLongPress
            >
              {row(close)}
            </Menu>
          )}
        </ThreadSwipeable>
      </View>
    </>
  );
});
