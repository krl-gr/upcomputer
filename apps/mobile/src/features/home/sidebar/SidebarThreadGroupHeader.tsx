import { useNavigation } from "@react-navigation/native";
import {
  threadGroupPinnable,
  type ThreadGroupDestination,
} from "@t3tools/client-runtime/state/thread-groups";
import {
  resolveThreadListSnoozeMenuSelection,
  type ProjectFolderDot,
  type ThreadListGroupHeading,
} from "@t3tools/client-runtime/state/thread-list";
import type { SnoozePreset } from "@t3tools/client-runtime/state/thread-settled";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import type { SnoozePresetSetting } from "@t3tools/contracts/settings";
import { UPCOMPUTER_PRODUCT_FLAGS } from "@t3tools/shared/productFlags";
import { part, plural, useGT, useMessages } from "gt-react-native";
import { memo, useState } from "react";
import { Pressable, View } from "react-native";
import Animated from "react-native-reanimated";

import { SymbolView } from "../../../components/ui/AppSymbol";
import { AppText as Text } from "../../../components/ui/AppText";
import * as Dialog from "../../../components/ui/Dialog";
import { Menu } from "../../../components/ui/Menu";
import { UpIcon } from "../../../components/up-icons/UpIcon";
import { useReduceMotionEnabled } from "../../../lib/appState";
import { cn } from "../../../lib/cn";
import { MOBILE_MOTION } from "../../../lib/designTokens";
import { PullRequestGlyph } from "../../pull-requests/pullRequestGlyphs";
import { taskRunCounts } from "../../tasks/taskPresentation";
import { ThreadRunCountNumbers } from "../../tasks/ThreadRunCounts";
import { archiveThreadGroup } from "../../thread-groups/archiveThreadGroup";
import { EASE_OUT } from "../../thread-groups/threadGroupMotion";
import { useThreadGroupRunCounts } from "../../thread-groups/threadGroupRunCounts";
import { CustomSnoozeSheet } from "../../threads/CustomSnoozeSheet";
import { ThreadGroupIcon, ThreadGroupTint } from "../../threads/ThreadGroupEditSheet";
import type { BulkThreadListHandlers } from "../../threads/ThreadListSelectionBar";
import {
  runThreadGroupHeadingAction,
  ungroupThreadGroup,
  type ThreadGroupHeadingChoice,
} from "../../threads/threadGroupActions";
import { useSidebarSurface } from "./sidebarSurface";
import { newThreadDestination, sidebarThreadGroupMenuActions } from "./sidebarThreadGroupMenu";
import { resolveUpcomputerGroupDot, selectCollapsedHeaderSignals } from "./threadGroupUpcomputer";

export const GROUP_DOT_CLASS_NAME: Record<ProjectFolderDot, string> = {
  attention: "bg-warning-foreground",
  failed: "bg-danger-foreground",
  unread: "bg-adaptive-emerald-600-400",
  working: "bg-adaptive-sky-600-400",
};

const NO_THREADS: readonly string[] = [];

/**
 * A thread group's heading in the Chats list. Tapping the name folds its rows; the count at the
 * end opens the group's page; a long press or ⋯ opens the group's menu.
 */
export const SidebarThreadGroupHeader = memo(function SidebarThreadGroupHeader(props: {
  readonly heading: ThreadListGroupHeading;
  readonly sharedWakeLabelText: string | undefined;
  readonly canEdit: boolean;
  readonly canPin: boolean;
  readonly canSettle: boolean;
  readonly canSnooze: boolean;
  /** The snooze choices of the heading's first machine. */
  readonly snoozePresets: ReadonlyArray<SnoozePreset> | undefined;
  readonly snoozePresetSettings: ReadonlyArray<SnoozePresetSetting> | undefined;
  readonly destinations: ReadonlyArray<ThreadGroupDestination>;
  readonly actions: BulkThreadListHandlers;
  readonly onToggle: (heading: ThreadListGroupHeading) => void;
  readonly onNewThread: (group: ThreadGroup, destination: ThreadGroupDestination) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const navigation = useNavigation();
  const drawer = useSidebarSurface() !== null;
  const reduceMotion = useReduceMotionEnabled();
  const [customSnoozeOpen, setCustomSnoozeOpen] = useState(false);
  const { heading, destinations } = props;
  const { group, collapsed } = heading;

  const rawRunCounts = useThreadGroupRunCounts(collapsed ? heading.threadKeys : NO_THREADS);
  const runCounts = taskRunCounts(rawRunCounts, m);
  const dot = resolveUpcomputerGroupDot(heading.dot, rawRunCounts);
  const signals = new Set(
    collapsed
      ? selectCollapsedHeaderSignals({ ...heading, dot, runCounts: rawRunCounts })
      : (["count"] as const),
  );
  const more = heading.partial ? "+" : "";
  const countLabel = `${heading.count}${more}`;
  const pullRequestLabel = `${heading.pullRequestCount}${more}`;

  const presets = props.snoozePresets ?? [];
  const menuActions = sidebarThreadGroupMenuActions(
    {
      destinations,
      pinned: threadGroupPinnable(heading.section) ? heading.section === "pinned" : null,
      canPin: props.canPin,
      snooze:
        heading.section === "snoozed"
          ? "wake"
          : [
              ...presets.map((preset) => ({
                id: `snooze:${preset.id}`,
                title: preset.label,
                subtitle: preset.whenLabel,
              })),
              { id: "snooze:custom", title: gt({ context: "custom snooze time" })`Custom…` },
            ],
      canSnooze: props.canSnooze,
      settled: UPCOMPUTER_PRODUCT_FLAGS.threadSettlement ? heading.section === "settled" : null,
      canSettle: props.canSettle,
      canEdit: props.canEdit,
    },
    m,
  );
  const openHub = () => navigation.navigate("ThreadGroupHub", { group });
  const run = (choice: ThreadGroupHeadingChoice) =>
    runThreadGroupHeadingAction(heading, choice, props.actions, m);
  const handleMenu = ({ nativeEvent }: { readonly nativeEvent: { readonly event: string } }) => {
    const { event } = nativeEvent;
    const destination = newThreadDestination(event, destinations);
    if (destination) props.onNewThread(group, destination);
    if (event === "open") openHub();
    if (event === "pin" || event === "unpin") run("pin");
    if (event === "settle") run("settle");
    if (event === "wake") run("wake");
    if (event === "archive") archiveThreadGroup(heading, props.actions, m);
    if (event === "edit") navigation.navigate("ThreadGroupEdit", group);
    if (event === "ungroup") ungroupThreadGroup(group);
    if (event === "snooze:custom") {
      setCustomSnoozeOpen(true);
      return;
    }
    const selection = resolveThreadListSnoozeMenuSelection({
      event,
      displayedPresets: presets,
      now: new Date(),
      presets: props.snoozePresetSettings,
      resolve: m,
    });
    if (selection._tag === "selected") run({ snoozedUntil: selection.preset.snoozedUntil });
    else if (selection._tag === "expired")
      Dialog.alert(
        gt`Could not snooze group`,
        gt`That snooze time has passed. Choose another time.`,
      );
  };

  const countText = gt`${plural(
    { count: heading.count },
    {
      one: part`${{ shown: countLabel }} thread`,
      other: part`${{ shown: countLabel }} threads`,
    },
  )}`;
  const accessibilityLabel = [
    group.name,
    countText,
    collapsed && runCounts.length > 0
      ? gt`Runs: ${{ counts: runCounts.map((count) => `${count.label} ${count.count}`).join(", ") }}`
      : null,
    props.sharedWakeLabelText,
    heading.pullRequestCount > 0 ? gt`Pull requests: ${{ count: pullRequestLabel }}` : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <View
      className={cn(
        "min-h-[44px] flex-row items-center android:min-h-[48px]",
        drawer ? "mx-2 pl-3" : "pl-5 pr-2",
      )}
    >
      {group.icon && group.icon.kind !== "emoji" ? (
        <ThreadGroupTint
          color={group.icon.color}
          heading
          inset={drawer ? 0 : 8}
          end={collapsed && !heading.active}
        />
      ) : null}
      <Menu
        accessibilityLabel={accessibilityLabel}
        actions={menuActions}
        style={{ minWidth: 0, flex: 1 }}
        onPressAction={handleMenu}
        shouldOpenOnLongPress
        track="sidebar.thread_group_menu"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityState={{ expanded: !collapsed }}
          accessibilityHint={
            collapsed ? gt`Shows the group's threads.` : gt`Hides the group's threads.`
          }
          className="min-h-[44px] flex-row items-center gap-2 active:opacity-60 android:min-h-[48px]"
          onPress={() => props.onToggle(heading)}
        >
          {/* Keyed by group, so a recycled row shows its own state without turning into it. */}
          <Animated.View
            key={heading.key}
            style={{
              transform: [{ rotate: collapsed ? "-90deg" : "0deg" }],
              transitionProperty: "transform",
              transitionDuration: reduceMotion ? 0 : MOBILE_MOTION.adjust,
              transitionTimingFunction: EASE_OUT,
            }}
          >
            <UpIcon name="chevron-down" size={17} tintColorClassName="accent-icon-muted" />
          </Animated.View>
          {group.icon ? <ThreadGroupIcon icon={group.icon} size={18} /> : null}
          <Text
            className="min-w-0 flex-1 text-base font-t3-medium text-foreground"
            numberOfLines={1}
          >
            {group.name}
          </Text>
        </Pressable>
      </Menu>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={gt`Open ${{ name: group.name }}`}
        className="min-h-[44px] min-w-[44px] shrink-0 flex-row items-center justify-end gap-2 pl-2 active:opacity-60 android:min-h-[48px] android:min-w-[48px]"
        onPress={openHub}
      >
        {signals.has("dot") && dot ? (
          <View className={cn("size-1.5 rounded-full", GROUP_DOT_CLASS_NAME[dot])} />
        ) : null}
        {signals.has("runCounts") ? (
          <ThreadRunCountNumbers counts={runCounts} textClassName="text-sm" />
        ) : null}
        {signals.has("pullRequestCount") ? (
          <View className="shrink-0 flex-row items-center gap-0.5">
            <SymbolView
              name={PullRequestGlyph.pullRequest}
              size={12}
              tintColorClassName="accent-foreground-tertiary"
            />
            <Text className="text-sm tabular-nums text-foreground-tertiary">
              {pullRequestLabel}
            </Text>
          </View>
        ) : null}
        {signals.has("sharedWakeAt") && props.sharedWakeLabelText ? (
          <View className="shrink-0 flex-row items-center gap-1">
            <SymbolView
              name="clock"
              size={12}
              tintColorClassName="accent-adaptive-sky-600-400"
              type="monochrome"
            />
            <Text className="text-sm text-adaptive-sky-600-400" numberOfLines={1}>
              {props.sharedWakeLabelText}
            </Text>
          </View>
        ) : null}
        {signals.has("count") ? (
          <Text className="min-w-3 text-right text-sm tabular-nums text-foreground-tertiary">
            {countLabel}
          </Text>
        ) : null}
      </Pressable>
      <Menu
        accessible
        accessibilityLabel={gt`Group actions for ${{ name: group.name }}`}
        accessibilityRole="button"
        actions={menuActions}
        onPressAction={handleMenu}
        track="sidebar.thread_group_menu"
      >
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className="size-[44px] items-center justify-center android:size-[48px]"
        >
          <SymbolView
            name="ellipsis"
            size={14}
            tintColorClassName="accent-icon-muted"
            type="monochrome"
          />
        </View>
      </Menu>
      {customSnoozeOpen ? (
        <CustomSnoozeSheet
          onClose={() => setCustomSnoozeOpen(false)}
          onSnooze={(snoozedUntil) => run({ snoozedUntil })}
        />
      ) : null}
    </View>
  );
});
