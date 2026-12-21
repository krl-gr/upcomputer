import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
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
import type { PendingDraftTask } from "../../../state/pending-new-tasks-model";
import { selectedThreadRowColors } from "../../threads/thread-list-row-appearance";
import { useSwipeRowDormant } from "../swipe-row-activation";
import { ThreadSwipeable } from "../thread-swipe-actions";
import { NoProjectIcon } from "./NoProjectIcon";
import { useSelectedRowColor, useSidebarSurface } from "./sidebarSurface";

const PROJECT_ICON_SIZE = 22;

/**
 * A new chat's unsent draft as the desktop sidebar shows it, among the thread rows: its project
 * icon, a quiet "Draft" word, the draft's text and when it was started. Swiping or a long press
 * discards it.
 */
export const SidebarDraftRow = memo(function SidebarDraftRow(props: {
  readonly draft: PendingDraftTask;
  readonly project: EnvironmentProject | null;
  /** The draft is in no project: the computer's scratch folder. */
  readonly scratch: boolean;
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
  const { colors } = useControlTheme();
  const sidebar = useSidebarSurface();
  const selectedColor = useSelectedRowColor();
  const dormant = useSwipeRowDormant(props.activationKey);
  const { draft, project } = props;
  const statusLabel = gt`Draft`;
  const discardLabel = gt({ context: "verb, thread action" })`Discard`;
  const foreground = props.selected
    ? selectedThreadRowColors.foregroundClassName
    : "text-foreground";
  const muted = props.selected
    ? selectedThreadRowColors.mutedForegroundClassName
    : "text-foreground-tertiary";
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
      <View
        className={cn("min-h-[48px] flex-row items-center gap-3 py-2.5", sidebar ? "px-3" : "px-5")}
      >
        {props.projectFiltered ? null : project === null || props.scratch ? (
          <NoProjectIcon size={PROJECT_ICON_SIZE} />
        ) : (
          <View accessibilityElementsHidden>
            <ProjectFavicon
              environmentId={project.environmentId}
              faviconPath={project.faviconPath}
              projectIcon={project.projectIcon}
              size={PROJECT_ICON_SIZE}
              projectTitle={project.title}
              workspaceRoot={project.workspaceRoot}
            />
          </View>
        )}
        <Text className="min-w-0 flex-1 text-base" numberOfLines={1}>
          <Text className={cn("text-base", props.selected ? foreground : "text-foreground-muted")}>
            {`${statusLabel}  `}
          </Text>
          <Text className={cn("text-base", foreground)}>{draft.title}</Text>
        </Text>
        <Text className={cn("text-base tabular-nums", muted)}>{props.timeLabel}</Text>
      </View>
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
