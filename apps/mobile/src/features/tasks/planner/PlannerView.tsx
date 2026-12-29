import { LegendList } from "@legendapp/list/react-native";
import { useNavigation } from "@react-navigation/native";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import {
  addDays,
  DAY_COUNT_OPTIONS,
  dateOfKey,
  localeWeekStart,
  todayKey,
  viewStartFor,
  type DateKey,
} from "@t3tools/tasks-client/planner/dates";
import type { PlannerTask } from "@t3tools/tasks-client/planner/pendingOps";
import type { PlannerStore } from "@t3tools/tasks-client/planner/plannerStore";
import { progressLabel, weekRangeOf } from "@t3tools/tasks-client/planner/progress";
import {
  PERSON_DONE_STATUS,
  PERSON_OPEN_STATUS,
  type TaskId,
  type TaskScheduleEntry,
  type TaskScheduleEntryId,
} from "@t3tools/tasks-contracts/v1";
import { n, part as gtPart, plural, useGT, useLocale } from "gt-react-native";
import type { MenuAction } from "@react-native-menu/menu";
import { memo, use, useEffect, useEffectEvent, useMemo, useState } from "react";
import {
  Alert,
  Dimensions,
  Platform,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { KeyboardController } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppActivityIndicator } from "../../../components/ui/AppActivityIndicator";
import { UpIcon } from "../../../components/up-icons/UpIcon";
import { AppText as Text } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import { EmptyState } from "../../../components/ui/EmptyState";
import { Menu } from "../../../components/ui/Menu";
import { SegmentedControl } from "../../../components/ui/SegmentedControl";
import { useContentTopInset } from "../../../components/ui/useBarInset";
import { cn } from "../../../lib/cn";
import { NativeScrollView } from "../../../native/NativeScrollViewMarker";
import { useNativeColumnLayoutMetrics } from "../../../native/native-layout-metrics";
import { useProjects } from "../../../state/entities";
import { useWorkspaceState } from "../../../state/workspace";
import { BotChatPanelContext } from "../../bots/chat/botChatPanelContext";
import { useSelectWorkspaceDetail } from "../../layout/workspace/useSelectWorkspaceDetail";
import { trackedPress } from "../../observability/uiAnalytics";
import { useScaledTextRole } from "../../settings/appearance/useScaledTextRole";
import { RowControl } from "../RowControl";
import { TaskProjectBadge } from "../TaskProjectBadge";
import { chooseTasksEnvironment, tasksEnvironments } from "../taskListState";
import { updateTasksPreferences, useTasksPreferences } from "../tasksPreferences";
import { useTasksAccess } from "../tasksRpc";
import { WeekCalendar } from "./PlannerCalendar";
import { plannerStoreFor, usePlanner, usePlannerAvailability } from "./plannerData";
import { EntryCard, type EntryCardLook, type EntryHandlers } from "./PlannerEntryCard";
import {
  CopySheet,
  DateSheet,
  DayTimingSheet,
  EntryTimingSheet,
  SettingsSheet,
} from "./PlannerSheets";
import {
  dayEntries,
  isFinishedTask,
  plannerDays,
  plannerGate,
  snapStackedWeek,
  steppedWeekStart,
  toggledEntryStatus,
  type StackedWeek,
  type WeekStep,
} from "./plannerState";

/** The bar row's height, as the panel's own top row beside it in the other views. */
const BAR_ROW_HEIGHT = Platform.OS === "android" ? 48 : 44;
/** The desktop hides the day steps when the week header is narrower than this (22rem). */
const DAY_STEPS_MIN_WIDTH = 352;
const LIST_HEADER_HEIGHT = 48;
/** The Tasks and Routines switch's width at the default text size. */
const KIND_SWITCH_WIDTH = 176;
const HANDLE_HEIGHT = 20;
const HANDLE_HIT_SLOP = { top: 12, bottom: 12, left: 24, right: 24 };
/** iOS keeps the switch's own size; Android's grows with the text, and its row with it. */
function useKindSwitchSize() {
  const { fontScale } = useWindowDimensions();
  const { lineHeight } = useScaledTextRole("footnote");
  const scale = Platform.OS === "android" ? Math.max(1, fontScale) : 1;
  return {
    width: KIND_SWITCH_WIDTH * scale,
    rowHeight: Math.max(LIST_HEADER_HEIGHT, Math.ceil(lineHeight * scale) + 22),
  };
}

/** A queue column narrower than this stacks its cards' buttons under the title. */
const NARROW_DAY_COLUMN = 150;

/**
 * The Planner, a view of a chat's side panel: the desktop planner at the panel's narrow width.
 * The week header, the day columns, the handle, then the person's list with its Tasks and
 * Routines switch. One computer at a time, as the desktop's planner.
 */
export function PlannerView() {
  const gt = useGT();
  const locale = useLocale();
  const { environments } = useWorkspaceState();
  const preferences = useTasksPreferences();
  const choices = tasksEnvironments(environments);
  const environmentId = chooseTasksEnvironment(
    choices,
    preferences.environmentId as EnvironmentId | null,
  );
  const environment = choices.find((choice) => choice.environmentId === environmentId) ?? null;
  const connected = environment?.connectionState === "connected";
  const access = useTasksAccess(connected ? environmentId : null);
  const planner = usePlannerAvailability(
    connected && access?.availability === "enabled" ? environmentId : null,
  );
  const gate = plannerGate({
    hasEnvironment: environmentId !== null,
    connected,
    access: access?.availability ?? null,
    planner,
  });
  const contentTopInset = useContentTopInset();
  const routines = preferences.plannerKind === "routine";
  if (gate !== "ready" || environmentId === null)
    return (
      <View className="flex-1" style={{ paddingTop: contentTopInset }}>
        <View className="justify-center px-5" style={{ minHeight: BAR_ROW_HEIGHT }}>
          <Text accessibilityRole="header" className="text-[17px] font-t3-bold text-foreground">
            {gt`Planner`}
          </Text>
        </View>
        <GateNotice gate={gate} routines={routines} />
      </View>
    );
  return (
    <PlannerBody
      key={environmentId}
      environmentId={environmentId}
      environments={choices.map((choice) => ({
        id: choice.environmentId,
        label: choice.environmentLabel,
        offline: choice.connectionState !== "connected",
      }))}
      routines={routines}
      canEdit={access?.canMutateTasks === true}
      locale={locale}
    />
  );
}

/**
 * The Planner settings last on screen, on Android. A turn of the device moves the panel between a sheet and a
 * column: that closes the settings with it, or drops them, and mounts a new Planner. The new one
 * opens them again when the window just changed its width.
 */
let lastSettings: {
  readonly environmentId: EnvironmentId;
  windowWidth: number;
  /** Null while they are open. */
  leftAt: number | null;
} | null = null;
const REOPENS_WITHIN_MS = 1500;
/** A sheet that opens while the panel's own comes or goes is closed with it. */
const PANEL_SETTLES_MS = 1000;

function reopensSettings(environmentId: EnvironmentId) {
  return (
    lastSettings?.environmentId === environmentId &&
    lastSettings.windowWidth !== Dimensions.get("window").width &&
    (lastSettings.leftAt === null || Date.now() - lastSettings.leftAt < REOPENS_WITHIN_MS)
  );
}

interface PlannerEnvironmentOption {
  readonly id: string;
  readonly label: string;
  readonly offline: boolean;
}

function PlannerBody(props: {
  readonly environmentId: EnvironmentId;
  readonly environments: readonly PlannerEnvironmentOption[];
  readonly routines: boolean;
  readonly canEdit: boolean;
  readonly locale: string;
}) {
  const gt = useGT();
  const navigation = useNavigation();
  const selectDetail = useSelectWorkspaceDetail();
  const insets = useSafeAreaInsets();
  const contentTopInset = useContentTopInset();
  const columnSafeBottom = useNativeColumnLayoutMetrics()?.safeArea.bottom;
  // In a bot chat's panel this is the composer and the tab row, which float over the list's end.
  const bottomInset = Platform.OS === "ios" ? (columnSafeBottom ?? insets.bottom) : insets.bottom;
  const window = useWindowDimensions();
  const preferences = useTasksPreferences();
  const kind = props.routines ? "routine" : "task";
  const store = plannerStoreFor(props.environmentId);
  const weekStartDay = preferences.weekStartDay ?? localeWeekStart(props.locale);
  const calendarView = preferences.weekView === "calendar";
  const today = todayKey();
  const dayCount = preferences.daysShown;
  const [start, setStart] = useState<DateKey>(() => viewStartFor(today, dayCount, weekStartDay));
  const [markedDate, setMarkedDate] = useState<DateKey>(today);
  const [showArchive, setShowArchive] = useState(false);
  // A selection belongs to one list: switching Tasks / Routines leaves select mode.
  const [selection, setSelection] = useState<{
    readonly kind: string;
    readonly ids: ReadonlySet<string>;
  } | null>(null);
  const selectMode = selection !== null && selection.kind === kind;
  const selected = selectMode ? selection.ids : NO_IDS;
  // The desktop's "Select items": entries of the week, moved, copied or deleted together.
  const [weekSelection, setWeekSelection] = useState<ReadonlySet<string> | null>(null);
  const [sheet, setSheet] = useState<
    | { readonly kind: "goto" | "move" | "copy" | "settings" }
    | { readonly kind: "entryTiming"; readonly entry: TaskScheduleEntry }
    | { readonly kind: "dayTiming"; readonly date: DateKey }
    | null
  >(null);
  const [reopens] = useState(() => reopensSettings(props.environmentId));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- waits for the native panel to settle after a turn of the device
  useEffect(() => {
    if (!reopens) return;
    const timer = setTimeout(
      () => setSheet((current) => current ?? { kind: "settings" }),
      PANEL_SETTLES_MS,
    );
    return () => clearTimeout(timer);
  }, [reopens]);
  const settingsOpen = sheet?.kind === "settings";
  const { environmentId } = props;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the Planner a turn of the device mounts in this one's place that the settings are open
  useEffect(() => {
    if (!settingsOpen || Platform.OS !== "android") return;
    const opened: NonNullable<typeof lastSettings> = {
      environmentId,
      windowWidth: Dimensions.get("window").width,
      leftAt: null,
    };
    lastSettings = opened;
    let settles: ReturnType<typeof setTimeout> | undefined;
    const turns = Dimensions.addEventListener("change", () => {
      clearTimeout(settles);
      // Still on screen by then, so this turn did not close them.
      settles = setTimeout(() => {
        opened.windowWidth = Dimensions.get("window").width;
      }, PANEL_SETTLES_MS);
    });
    return () => {
      turns.remove();
      clearTimeout(settles);
      opened.leftAt = Date.now();
    };
  }, [settingsOpen, environmentId]);
  const closeSettings = () => {
    // The person closed them, not a turn: the next Planner leaves them closed.
    if (lastSettings?.windowWidth === Dimensions.get("window").width) lastSettings = null;
    setSheet(null);
  };
  const days = plannerDays(start, dayCount);
  const snapshot = usePlanner({
    store,
    kind,
    archiveVisible: showArchive,
    weekFrom: days[0]!,
    weekTo: days.at(-1)!,
    progressWindow: props.routines ? weekRangeOf(today, weekStartDay) : null,
  });
  const projects = useProjects().filter((project) => project.environmentId === props.environmentId);
  const projectById = new Map<string, EnvironmentProject>(
    projects.map((project) => [project.id, project]),
  );
  const list = showArchive ? snapshot.archive : snapshot.active;
  const tasks = list.ids.flatMap((id) => {
    const task = snapshot.view.tasks.get(id);
    return task ? [task] : [];
  });
  const leaveComposer = use(BotChatPanelContext)?.leaveComposer;
  const openTask = (taskId: string, title: string) => {
    // React Native's own dismiss does not reach a chat composer's native field.
    void KeyboardController.dismiss();
    selectDetail({
      name: "Task",
      params: { environmentId: String(props.environmentId), taskId, title },
    });
  };
  const step = (to: WeekStep) =>
    setStart(steppedWeekStart({ start, step: to, today, dayCount, weekStartDay }));
  const dayName = (date: DateKey) =>
    dateOfKey(date).toLocaleDateString(props.locale, {
      weekday: "long",
      month: "short",
      day: "numeric",
    });
  const selectedTasks = tasks.filter((task) => selected.has(task.id));
  const exitSelect = () => setSelection(null);
  const selectedEntryIds = useMemo(() => {
    if (!weekSelection || weekSelection.size === 0) return [];
    const ordered: string[] = [];
    for (const date of [...snapshot.view.days.keys()].sort()) {
      for (const entry of snapshot.view.days.get(date) ?? []) {
        if (weekSelection.has(entry.id)) ordered.push(entry.id);
      }
    }
    return ordered.length > 0 ? ordered : [...weekSelection];
  }, [weekSelection, snapshot.view.days]);
  const handlers: EntryHandlers = {
    onOpen: (entry, title) => openTask(entry.taskId, title),
    onToggle: (entry) =>
      void store.updateEntry({
        id: entry.id as TaskScheduleEntryId,
        status: toggledEntryStatus(entry.status),
      }),
    onStatus: (entry, status) =>
      void store.updateEntry({ id: entry.id as TaskScheduleEntryId, status }),
    onMoveNext: (entry) =>
      void store.moveEntries({
        ids: [entry.id as TaskScheduleEntryId],
        date: addDays(entry.date, 1),
        placement: { at: "bottom" },
      }),
    onCopyNext: (entry) =>
      void store.copyEntries({
        ids: [entry.id as TaskScheduleEntryId],
        dates: [addDays(entry.date, 1)],
        placement: { at: "bottom" },
      }),
    onTiming: (entry) => setSheet({ kind: "entryTiming", entry }),
    onDelete: (entry) => void store.deleteEntries([entry.id]),
    onToggleSelected: (entryId) => {
      const next = new Set(weekSelection ?? NO_IDS);
      if (!next.delete(entryId)) next.add(entryId);
      setWeekSelection(next);
    },
  };
  const look: EntryCardLook = {
    cardStyle: preferences.cardStyle,
    locale: props.locale,
    canEdit: props.canEdit,
    selectMode: weekSelection !== null,
  };
  const weekDays = days.map((date) => ({
    date,
    entries: dayEntries(snapshot.view.days.get(date), snapshot.view.tasks),
  }));

  // The desktop's stacked layout: the week with its header is hidden, takes 40% of the room under
  // the header, or all of it down to the list header. The handle drags it and it snaps on release.
  // The panel is a column of the window in split view.
  const [pane, setPane] = useState({ width: window.width, height: window.height });
  const paneHeight = pane.height;
  // Kept on the phone, so the week stays where the handle left it when the Planner comes back.
  const stacked = preferences.weekStacked;
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const weekHeaderHeight = BAR_ROW_HEIGHT + 8;
  const listHeaderHeight = useKindSwitchSize().rowHeight;
  const room = Math.max(0, paneHeight - contentTopInset - bottomInset - listHeaderHeight);
  const stackedHeight = {
    hidden: 0,
    split: weekHeaderHeight + (room + listHeaderHeight - weekHeaderHeight) * 0.4,
    full: room,
  }[stacked];
  const clampWeek = (height: number) => Math.max(0, Math.min(room, height));
  const dragWeek = useEffectEvent((dy: number) => setDragHeight(clampWeek(stackedHeight + dy)));
  const dropWeek = useEffectEvent((dy: number) =>
    updateTasksPreferences({ weekStacked: snapStackedWeek(clampWeek(stackedHeight + dy), room) }),
  );
  const endWeekDrag = useEffectEvent(() => setDragHeight(null));
  // A gesture-handler pan, not a PanResponder: on Android the calendar's scroll view took the
  // touch from the handle's hit slop. Built once, so a re-render never swaps it mid-drag.
  const [handleGesture] = useState(() =>
    Gesture.Pan()
      .hitSlop(HANDLE_HIT_SLOP)
      .shouldCancelWhenOutside(false)
      .runOnJS(true)
      .onUpdate((event) => dragWeek(event.translationY))
      .onEnd((event, success) => {
        if (success) dropWeek(event.translationY);
      })
      .onFinalize(() => endWeekDrag()),
  );
  const weekGone = stacked === "hidden" && dragHeight === null;
  const listGone = stacked === "full" && dragHeight === null;

  const create = trackedPress(
    "button",
    props.routines ? "planner.create_routine" : "planner.create_task",
    () =>
      navigation.navigate("TaskCreate", {
        environmentId: String(props.environmentId),
        plannerKind: kind,
      }),
  );

  const listEmpty =
    list.status === "LoadingFirstPage" ? (
      <View className="items-center py-8">
        <AppActivityIndicator
          colorClassName="accent-icon"
          accessibilityLabel={props.routines ? gt`Loading routines` : gt`Loading tasks`}
        />
      </View>
    ) : (
      <View className="px-8 py-6">
        <EmptyState
          variant="plain"
          title={
            list.error
              ? gt`Couldn't load tasks`
              : showArchive
                ? props.routines
                  ? gt`No done or archived routines`
                  : gt`No done or archived tasks`
                : props.routines
                  ? gt`No routines yet`
                  : gt`No tasks yet`
          }
          detail={
            list.error ??
            (showArchive
              ? ""
              : props.routines
                ? gt`Tap + to add a habit or chore that repeats on a schedule.`
                : gt`Tap + to add one, or ask any thread to plan the work for you.`)
          }
        />
      </View>
    );

  return (
    <View
      className="flex-1"
      style={{ paddingTop: contentTopInset }}
      onLayout={({ nativeEvent: { layout } }) =>
        setPane({ width: layout.width, height: layout.height })
      }
    >
      <View style={{ height: dragHeight ?? stackedHeight }} className="overflow-hidden">
        {weekSelection !== null ? (
          <WeekSelectionHeader
            count={weekSelection.size}
            onMove={() => setSheet({ kind: "move" })}
            onCopy={() => setSheet({ kind: "copy" })}
            onDelete={() =>
              Alert.alert(
                gt`Delete selected entries`,
                gt`${plural({ count: weekSelection.size }, { one: gtPart`${n} entry is taken off the schedule. The tasks stay.`, other: gtPart`${n} entries are taken off the schedule. The tasks stay.` })}`,
                [
                  { text: gt`Cancel`, style: "cancel" },
                  {
                    text: gt({ context: "button that confirms deleting" })`Delete`,
                    style: "destructive",
                    onPress: () => {
                      void store.deleteEntries(selectedEntryIds);
                      setWeekSelection(null);
                    },
                  },
                ],
              )
            }
            onCancel={() => setWeekSelection(null)}
          />
        ) : (
          <WeekHeader
            start={start}
            days={days}
            locale={props.locale}
            dayCount={dayCount}
            calendarView={calendarView}
            width={pane.width}
            onStep={step}
            onGoToDate={() => setSheet({ kind: "goto" })}
            onSelectItems={() => setWeekSelection(NO_IDS)}
            onSettings={() => setSheet({ kind: "settings" })}
            onView={(weekView) => updateTasksPreferences({ weekView })}
            onDayCount={(count) => {
              updateTasksPreferences({ daysShown: count });
              setStart(viewStartFor(start, count, weekStartDay));
            }}
          />
        )}
        {calendarView ? (
          <View className="flex-1 border-t border-border-subtle">
            <WeekCalendar
              days={weekDays}
              today={today}
              markedDate={markedDate}
              onMark={setMarkedDate}
              projectById={projectById}
              look={look}
              slotHeight={preferences.slotHeight}
              defaultTaskDuration={preferences.defaultTaskDuration}
              defaultRoutineDuration={preferences.defaultRoutineDuration}
              selectedIds={weekSelection ?? NO_IDS}
              handlers={handlers}
              onMoveEntry={(entry, target) => {
                const movingBlock = weekSelection !== null && weekSelection.has(entry.id);
                const ids = movingBlock ? selectedEntryIds : [entry.id];
                void store.moveEntries({
                  ids: ids as TaskScheduleEntryId[],
                  date: target.date,
                  startTime: target.startTime,
                });
                if (movingBlock) setWeekSelection(null);
              }}
              onResizeEntry={(entry, durationMinutes) =>
                void store.updateEntry({ id: entry.id as TaskScheduleEntryId, durationMinutes })
              }
            />
          </View>
        ) : (
          <View className="flex-1 flex-row border-t border-border-subtle">
            {weekDays.map((day, index) => (
              <DayColumn
                key={day.date}
                date={day.date}
                first={index === 0}
                today={day.date === today}
                marked={day.date === markedDate}
                entries={day.entries}
                projectById={projectById}
                look={look}
                selectedIds={weekSelection ?? NO_IDS}
                handlers={handlers}
                onMark={() => setMarkedDate(day.date)}
                onRescheduleIncomplete={() => void store.moveOpen(day.date, addDays(today, 1))}
                onTiming={() => setSheet({ kind: "dayTiming", date: day.date })}
                narrow={pane.width / dayCount < NARROW_DAY_COLUMN}
              />
            ))}
          </View>
        )}
      </View>
      <View className="z-10 h-0 items-center">
        <GestureDetector gesture={handleGesture}>
          <View
            collapsable={false}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={gt`Resize the week`}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={(event) => {
              const order: readonly StackedWeek[] = ["hidden", "split", "full"];
              const next =
                order.indexOf(stacked) + (event.nativeEvent.actionName === "increment" ? 1 : -1);
              updateTasksPreferences({
                weekStacked: order[Math.max(0, Math.min(order.length - 1, next))]!,
              });
            }}
            // iOS hit-tests the view's slop; Android's gesture handler uses the gesture's.
            hitSlop={HANDLE_HIT_SLOP}
            className="items-center justify-center rounded-full border border-border bg-card shadow-sm"
            style={{
              width: 48,
              height: HANDLE_HEIGHT,
              marginTop: weekGone ? 4 : -HANDLE_HEIGHT / 2,
            }}
          >
            <View className="h-[3px] w-6 rounded-full bg-foreground-muted opacity-50" />
          </View>
        </GestureDetector>
      </View>
      <View
        className={cn("flex-1", !weekGone && "border-t border-border-subtle")}
        // With the week hidden the handle sits at the top, clear of the list header's buttons.
        style={weekGone ? { paddingTop: HANDLE_HEIGHT } : undefined}
      >
        {selectMode ? (
          <BulkBar
            selected={selectedTasks}
            routines={props.routines}
            queueDate={showArchive || calendarView ? null : markedDate}
            queueDateLabel={dayName(markedDate)}
            environmentId={props.environmentId}
            projects={projects}
            moveTargets={
              showArchive
                ? []
                : tasks.filter(
                    (task, index) =>
                      !selected.has(task.id) &&
                      // "Under the last loaded row" would land among rows not loaded yet.
                      (list.status === "Exhausted" || index < tasks.length - 1),
                  )
            }
            onExit={exitSelect}
            onRun={(action) => {
              exitSelect();
              void action(
                store,
                selectedTasks.map((task) => task.id),
              );
            }}
          />
        ) : (
          <ListHeader
            routines={props.routines}
            canEdit={props.canEdit}
            showArchive={showArchive}
            environmentId={props.environmentId}
            environments={props.environments}
            onKind={(next) => updateTasksPreferences({ plannerKind: next })}
            onCreate={create}
            onSelect={() => setSelection({ kind, ids: NO_IDS })}
            onToggleArchive={() => {
              setShowArchive(!showArchive);
              setSelection(null);
            }}
          />
        )}
        {snapshot.rangeError ? (
          <Text selectable className="px-4 pt-2 text-sm text-foreground-muted">
            {gt`The planner didn't load: ${{ error: snapshot.rangeError }}`}
          </Text>
        ) : null}
        {listGone ? null : (
          <LegendList
            data={tasks}
            extraData={[
              selected,
              selectMode,
              snapshot.progress,
              markedDate,
              calendarView,
              preferences.showProgress,
            ]}
            keyExtractor={(task) => task.id}
            estimatedItemSize={92}
            drawDistance={800}
            recycleItems
            showsVerticalScrollIndicator={Platform.OS !== "android"}
            renderScrollComponent={Platform.OS === "ios" ? NativeScrollView : undefined}
            onScrollBeginDrag={leaveComposer}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingTop: 8, paddingBottom: bottomInset + 8 }}
            onEndReached={() => {
              if (list.status === "CanLoadMore") store.loadMore(showArchive ? "archive" : "active");
            }}
            onEndReachedThreshold={0.5}
            renderItem={({ item }) => (
              <PlannerTaskRow
                task={item}
                routines={props.routines}
                canEdit={props.canEdit}
                environmentId={props.environmentId}
                projects={projects}
                project={projectById.get(item.projectId) ?? null}
                progress={
                  preferences.showProgress ? progressLabel(snapshot.progress.get(item.id)) : null
                }
                queueDate={showArchive || calendarView ? null : markedDate}
                queueDateLabel={dayName(markedDate)}
                moveTargets={snapshot.active.ids.flatMap((id) => {
                  const task = snapshot.view.tasks.get(id);
                  return task && task.id !== item.id ? [task] : [];
                })}
                selectMode={selectMode}
                selected={selected.has(item.id)}
                onToggleSelected={() => {
                  const next = new Set(selected);
                  if (!next.delete(item.id)) next.add(item.id);
                  setSelection({ kind, ids: next });
                }}
                store={store}
                onOpen={() => openTask(item.id, item.title)}
                onCreateNear={(where) =>
                  navigation.navigate("TaskCreate", {
                    environmentId: String(props.environmentId),
                    plannerKind: kind,
                    projectId: item.projectId,
                    ...(where === "above" ? { beforeTaskId: item.id } : { afterTaskId: item.id }),
                  })
                }
              />
            )}
            ListFooterComponent={
              list.status === "LoadingMore" ? (
                <View className="items-center py-4">
                  <AppActivityIndicator
                    colorClassName="accent-icon"
                    accessibilityLabel={gt`Loading…`}
                  />
                </View>
              ) : list.status === "CanLoadMore" ? (
                <View className="items-center py-4">
                  <Button
                    label={gt`Load more`}
                    onPress={() => store.loadMore(showArchive ? "archive" : "active")}
                  />
                </View>
              ) : undefined
            }
            ListEmptyComponent={listEmpty}
          />
        )}
      </View>
      {sheet?.kind === "goto" ? (
        <DateSheet
          title={gt`Go to date`}
          locale={props.locale}
          weekStartDay={weekStartDay}
          initialMonth={start}
          onPick={(date) => {
            setSheet(null);
            setStart(viewStartFor(date, dayCount, weekStartDay));
          }}
          onClose={() => setSheet(null)}
        />
      ) : sheet?.kind === "move" ? (
        <DateSheet
          title={gt({ context: "button that moves the selected entries to a date" })`Move`}
          locale={props.locale}
          weekStartDay={weekStartDay}
          initialMonth={start}
          onPick={(date) => {
            setSheet(null);
            void store.moveEntries({
              ids: selectedEntryIds as TaskScheduleEntryId[],
              date,
              placement: { at: "bottom" },
            });
            setWeekSelection(null);
          }}
          onClose={() => setSheet(null)}
        />
      ) : sheet?.kind === "copy" ? (
        <CopySheet
          locale={props.locale}
          weekStartDay={weekStartDay}
          initialMonth={start}
          onCopy={(dates, at) => {
            setSheet(null);
            void store.copyEntries({
              ids: selectedEntryIds as TaskScheduleEntryId[],
              dates: [...dates],
              placement: { at },
            });
            setWeekSelection(null);
          }}
          onClose={() => setSheet(null)}
        />
      ) : sheet?.kind === "settings" ? (
        <SettingsSheet
          environmentId={props.environmentId}
          locale={props.locale}
          canEdit={props.canEdit}
          onClose={closeSettings}
        />
      ) : sheet?.kind === "entryTiming" ? (
        <EntryTimingSheet
          entry={sheet.entry}
          locale={props.locale}
          onSave={(timing) => {
            void store.updateEntry({ id: sheet.entry.id as TaskScheduleEntryId, ...timing });
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      ) : sheet?.kind === "dayTiming" ? (
        <DayTimingSheet
          entries={dayEntries(snapshot.view.days.get(sheet.date), snapshot.view.tasks)}
          locale={props.locale}
          store={store}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </View>
  );
}

const NO_IDS: ReadonlySet<string> = new Set();

/**
 * The desktop's week header: the month and year, back and forward a week or a day, Today, and
 * its menu. The first row of the view, where the panel's other views show their name.
 */
function WeekHeader(props: {
  readonly start: DateKey;
  readonly days: readonly DateKey[];
  readonly locale: string;
  readonly dayCount: number;
  readonly calendarView: boolean;
  readonly width: number;
  readonly onStep: (step: WeekStep) => void;
  readonly onGoToDate: () => void;
  readonly onSelectItems: () => void;
  readonly onSettings: () => void;
  readonly onView: (view: "queue" | "calendar") => void;
  readonly onDayCount: (count: (typeof DAY_COUNT_OPTIONS)[number]) => void;
}) {
  const gt = useGT();
  const first = dateOfKey(props.days[0] ?? props.start);
  const month = first.toLocaleDateString(props.locale, { month: "long" });
  const year = first.getFullYear();
  const daySteps = props.width - 32 >= DAY_STEPS_MIN_WIDTH;
  return (
    <View className="flex-row items-center gap-[3px] pb-2 pl-5 pr-4">
      <View className="mr-1 min-w-0 flex-1 justify-center" style={{ minHeight: BAR_ROW_HEIGHT }}>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.4}
          minimumFontScale={0.55}
          className="text-[17px] text-foreground"
        >
          <Text className="font-t3-bold">{month}</Text>
          <Text className="font-t3-bold text-foreground-muted"> {year}</Text>
        </Text>
      </View>
      <RowControl
        outlined
        icon="chevrons-left"
        accessibilityLabel={gt`Previous week`}
        onPress={() => props.onStep("previous-week")}
      />
      {daySteps ? (
        <RowControl
          outlined
          icon="chevron-left"
          accessibilityLabel={gt`Previous day`}
          onPress={() => props.onStep("previous-day")}
        />
      ) : null}
      <RowControl
        outlined
        label={gt`Today`}
        accessibilityLabel={gt`Today`}
        onPress={() => props.onStep("today")}
      />
      {daySteps ? (
        <RowControl
          outlined
          icon="chevron-right"
          accessibilityLabel={gt`Next day`}
          onPress={() => props.onStep("next-day")}
        />
      ) : null}
      <RowControl
        outlined
        icon="chevrons-right"
        accessibilityLabel={gt`Next week`}
        onPress={() => props.onStep("next-week")}
      />
      <Menu
        title={gt`View options`}
        actions={[
          { id: "goto", title: gt`Go to date`, image: "calendar" },
          { id: "select", title: gt`Select items`, image: "checkmark.circle" },
          { id: "settings", title: gt`Settings`, image: "gearshape" },
          {
            id: "days",
            title: gt`Days shown`,
            // A submenu: with its four rows inline the menu is taller than iOS shows at once.
            subtitle: String(props.dayCount),
            subactions: DAY_COUNT_OPTIONS.map((count) => ({
              id: `days:${count}`,
              title: String(count),
              state: count === props.dayCount ? ("on" as const) : ("off" as const),
            })),
          },
          {
            id: "view",
            title: gt({ context: "heading: how the week is shown" })`View`,
            displayInline: true,
            subactions: [
              {
                id: "view:queue",
                title: gt({ context: "week view that lists each day's entries in order" })`Queue`,
                state: props.calendarView ? "off" : "on",
              },
              {
                id: "view:calendar",
                title: gt({ context: "week view with entries placed by time" })`Calendar`,
                state: props.calendarView ? "on" : "off",
              },
            ],
          },
        ]}
        onPressAction={({ nativeEvent }) => {
          const id = nativeEvent.event;
          const count = DAY_COUNT_OPTIONS.find((option) => `days:${option}` === id);
          if (count !== undefined) props.onDayCount(count);
          else if (id === "goto") props.onGoToDate();
          else if (id === "select") props.onSelectItems();
          else if (id === "settings") props.onSettings();
          else if (id === "view:queue") props.onView("queue");
          else if (id === "view:calendar") props.onView("calendar");
        }}
      >
        <RowControl outlined icon="more-horizontal" accessibilityLabel={gt`View options`} />
      </Menu>
    </View>
  );
}

/**
 * The week header while "Select items" is on, as the desktop's: the count, then Move, Copy and
 * Delete for the selected entries, and Cancel.
 */
function WeekSelectionHeader(props: {
  readonly count: number;
  readonly onMove: () => void;
  readonly onCopy: () => void;
  readonly onDelete: () => void;
  readonly onCancel: () => void;
}) {
  const gt = useGT();
  const none = props.count === 0;
  return (
    <View className="flex-row items-center gap-[3px] pb-2 pl-5 pr-4">
      <View className="mr-1 min-w-0 flex-1 justify-center" style={{ minHeight: BAR_ROW_HEIGHT }}>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.4}
          minimumFontScale={0.55}
          className="text-[17px] text-foreground"
        >
          <Text className="font-t3-bold">
            {gt({ context: "heading of the selected entries" })`Selected`}
          </Text>
          <Text className="font-t3-medium tabular-nums text-foreground-muted">
            {" "}
            {gt`${plural({ count: props.count }, { one: gtPart`${n} item`, other: gtPart`${n} items` })}`}
          </Text>
        </Text>
      </View>
      <RowControl
        outlined
        label={gt({ context: "button that moves the selected entries to a date" })`Move`}
        accessibilityLabel={gt({
          context: "button that moves the selected entries to a date",
        })`Move`}
        disabled={none}
        onPress={props.onMove}
      />
      <RowControl
        outlined
        label={gt({ context: "button that copies the selected entries to dates" })`Copy`}
        accessibilityLabel={gt({
          context: "button that copies the selected entries to dates",
        })`Copy`}
        disabled={none}
        onPress={props.onCopy}
      />
      <RowControl
        outlined
        danger
        label={gt`Delete`}
        accessibilityLabel={gt`Delete`}
        disabled={none}
        onPress={props.onDelete}
      />
      <RowControl outlined icon="close" accessibilityLabel={gt`Cancel`} onPress={props.onCancel} />
    </View>
  );
}

/**
 * The desktop's list header: Tasks or Routines, then New and the list's menu (Select, Show
 * archive, and the computer when there is more than one).
 */
function ListHeader(props: {
  readonly routines: boolean;
  readonly canEdit: boolean;
  readonly showArchive: boolean;
  readonly environmentId: EnvironmentId;
  readonly environments: readonly PlannerEnvironmentOption[];
  readonly onKind: (kind: "task" | "routine") => void;
  readonly onCreate: () => void;
  readonly onSelect: () => void;
  readonly onToggleArchive: () => void;
}) {
  const gt = useGT();
  const kindSwitch = useKindSwitchSize();
  const actions: MenuAction[] = [
    { id: "select", title: gt({ context: "menu item that turns on select mode" })`Select` },
    { id: "archive", title: gt`Show archive`, state: props.showArchive ? "on" : "off" },
    ...(props.environments.length > 1
      ? [
          {
            id: "environment",
            title: gt`Environment`,
            displayInline: true,
            subactions: props.environments.map((environment) => ({
              id: `environment:${environment.id}`,
              title: environment.label,
              subtitle: environment.offline ? gt`Offline` : undefined,
              state: environment.id === props.environmentId ? ("on" as const) : ("off" as const),
            })),
          },
        ]
      : []),
  ];
  return (
    <View
      className="flex-row items-center gap-1 border-b border-border-subtle pl-4 pr-4"
      style={{ height: kindSwitch.rowHeight }}
    >
      <View className="shrink" style={{ width: kindSwitch.width }}>
        <SegmentedControl
          size="compact"
          options={[
            { value: "task" as const, label: gt`Tasks` },
            { value: "routine" as const, label: gt`Routines` },
          ]}
          selected={props.routines ? "routine" : "task"}
          onSelect={props.onKind}
        />
      </View>
      <View className="flex-1" />
      <RowControl
        outlined
        icon="plus"
        accessibilityLabel={props.routines ? gt`New routine` : gt`New task`}
        disabled={!props.canEdit}
        onPress={props.onCreate}
      />
      <Menu
        title={gt`List options`}
        actions={actions}
        onPressAction={({ nativeEvent }) => {
          const id = nativeEvent.event;
          if (id === "select") props.onSelect();
          else if (id === "archive") props.onToggleArchive();
          else if (id.startsWith("environment:"))
            updateTasksPreferences({ environmentId: id.slice("environment:".length) });
        }}
      >
        <RowControl outlined icon="more-horizontal" accessibilityLabel={gt`List options`} />
      </Menu>
    </View>
  );
}

/**
 * A day column: the weekday and date (the marked day's in a filled badge), the day's menu, and
 * its entry cards in queue order. Tapping the header marks the day "Add to queue" adds to.
 */
const DayColumn = memo(function DayColumn(props: {
  readonly date: DateKey;
  readonly first: boolean;
  readonly today: boolean;
  readonly marked: boolean;
  readonly entries: ReturnType<typeof dayEntries>;
  readonly projectById: ReadonlyMap<string, EnvironmentProject>;
  readonly look: EntryCardLook;
  readonly selectedIds: ReadonlySet<string>;
  readonly handlers: EntryHandlers;
  readonly onMark: () => void;
  readonly onRescheduleIncomplete: () => void;
  readonly onTiming: () => void;
  /** Too narrow for a title beside the card's buttons. */
  readonly narrow: boolean;
}) {
  const gt = useGT();
  const { locale } = props.look;
  const day = dateOfKey(props.date);
  const weekday = day.toLocaleDateString(locale, { weekday: "short" });
  const hasOpen = props.entries.some(({ entry }) => entry.status === "open");
  return (
    <View className={cn("min-w-0 flex-1", !props.first && "border-l border-border-subtle")}>
      {/* The desktop's columns: today's on the plain surface, the other days a shade darker. */}
      {props.today ? null : <View className="absolute inset-0 bg-border opacity-20" />}
      <View className="flex-row items-center border-b border-border-subtle px-1 py-1.5">
        <View className="w-6" />
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: props.marked }}
          accessibilityLabel={day.toLocaleDateString(locale, {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
          accessibilityHint={gt`Marks the day that Add to queue adds to`}
          onPress={props.onMark}
          className="min-w-0 flex-1 flex-row flex-wrap items-center justify-center gap-1"
        >
          <Text className="text-[13px] font-t3-bold text-foreground">{weekday}</Text>
          <View
            className={cn("min-w-6 items-center rounded-full px-1.5", props.marked && "bg-primary")}
          >
            <Text
              className={cn(
                "text-[13px] font-t3-bold tabular-nums",
                props.marked ? "text-primary-foreground" : "text-foreground-muted",
              )}
            >
              {day.getDate()}
            </Text>
          </View>
        </Pressable>
        {props.look.canEdit ? (
          <Menu
            title={gt`Day options`}
            actions={[
              {
                id: "reschedule",
                title: gt`Reschedule incomplete`,
                attributes: hasOpen ? undefined : { disabled: true },
              },
              {
                id: "timing",
                title: gt`Set time & duration`,
                attributes: props.entries.length > 0 ? undefined : { disabled: true },
              },
            ]}
            onPressAction={({ nativeEvent }) => {
              if (nativeEvent.event === "reschedule") props.onRescheduleIncomplete();
              else if (nativeEvent.event === "timing") props.onTiming();
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={gt`Day options`}
              hitSlop={8}
              className="h-6 w-6 items-center justify-center"
            >
              <UpIcon name="more-horizontal" size={17} tintColorClassName="accent-icon-muted" />
            </Pressable>
          </Menu>
        ) : (
          <View className="w-6" />
        )}
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 6, gap: 4 }}
        showsVerticalScrollIndicator={false}
      >
        {props.entries.map(({ entry, task }) => (
          <EntryCard
            key={entry.id}
            entry={entry}
            task={task}
            project={task ? (props.projectById.get(task.projectId) ?? null) : null}
            look={props.look}
            selected={props.selectedIds.has(entry.id)}
            handlers={props.handlers}
            stacked={props.narrow}
          />
        ))}
      </ScrollView>
    </View>
  );
});

type BulkAction = (store: PlannerStore, ids: readonly string[]) => Promise<unknown>;

/** Select mode's bar, as the desktop's list header holds it: the count and the bulk actions. */
function BulkBar(props: {
  readonly selected: readonly PlannerTask[];
  readonly routines: boolean;
  readonly queueDate: DateKey | null;
  readonly queueDateLabel: string;
  readonly environmentId: EnvironmentId;
  readonly projects: readonly EnvironmentProject[];
  /** The tasks the selected ones can go under. */
  readonly moveTargets: readonly PlannerTask[];
  readonly onExit: () => void;
  readonly onRun: (action: BulkAction) => void;
}) {
  const gt = useGT();
  const kindSwitch = useKindSwitchSize();
  const none = props.selected.length === 0;
  const firstProject = props.selected[0]?.projectId ?? null;
  const mixedProject = props.selected.some((task) => task.projectId !== firstProject);
  const project = mixedProject
    ? null
    : (props.projects.find((candidate) => candidate.id === firstProject) ?? null);
  const projectLabel = mixedProject
    ? gt({ context: "a selection of tasks from several projects" })`Mixed`
    : (project?.title ?? gt`Project`);
  const finished = props.selected.filter(isFinishedTask).length;
  const state =
    finished === 0 ? "active" : finished === props.selected.length ? "finished" : "mixed";
  return (
    <View
      className="flex-row items-center gap-1 border-b border-border-subtle px-4"
      style={{ height: kindSwitch.rowHeight }}
    >
      <Text className="ml-1 flex-1 text-[16px] font-t3-bold tabular-nums text-foreground">
        {props.selected.length}
      </Text>
      <Menu
        title={gt`Project`}
        actions={props.projects.map((candidate) => ({
          id: candidate.id,
          title: candidate.title,
          state:
            !mixedProject && candidate.id === firstProject ? ("on" as const) : ("off" as const),
        }))}
        onPressAction={({ nativeEvent }) => {
          const projectId = nativeEvent.event as ProjectId;
          const moving = props.selected.filter((task) => task.projectId !== projectId);
          if (none || moving.length === 0) return;
          props.onRun((store) =>
            Promise.all(moving.map((task) => store.updateTask(task.id, { projectId }))),
          );
        }}
      >
        <RowControl
          outlined
          picker
          accessibilityLabel={gt`Project, ${{ project: projectLabel }}`}
          disabled={none}
          leading={
            mixedProject || project === null ? undefined : (
              <TaskProjectBadge environmentId={props.environmentId} project={project} size={18} />
            )
          }
          label={projectLabel}
        />
      </Menu>
      {state !== "active" ? (
        <RowControl
          outlined
          icon="undo"
          accessibilityLabel={gt({ context: "button that unarchives the selected tasks" })`Restore`}
          disabled={none}
          onPress={() => props.onRun((store, ids) => store.restore(ids))}
        />
      ) : null}
      {state !== "finished" ? (
        <>
          <RowControl
            outlined
            icon="circle-check"
            accessibilityLabel={gt`Mark as done`}
            disabled={none}
            onPress={() => props.onRun((store, ids) => store.markDone(ids))}
          />
          <RowControl
            outlined
            icon="archive"
            accessibilityLabel={gt({ context: "button that archives the selected tasks" })`Archive`}
            disabled={none}
            onPress={() => props.onRun((store, ids) => store.archive(ids))}
          />
        </>
      ) : null}
      {props.queueDate !== null ? (
        <RowControl
          outlined
          icon="list-plus"
          accessibilityLabel={gt`Add to queue for ${{ date: props.queueDateLabel }}`}
          disabled={none}
          onPress={() =>
            props.onRun((store, ids) =>
              store.addEntries({ taskIds: ids as TaskId[], date: props.queueDate! }),
            )
          }
        />
      ) : null}
      <Menu
        title={gt`More bulk actions`}
        actions={[
          { id: "top", title: gt`Move tasks to top`, image: "arrow.up.to.line" },
          {
            id: "under",
            title: gt`Move tasks under…`,
            image: "arrow.down.to.line",
            attributes: props.moveTargets.length > 0 ? undefined : { disabled: true },
            subactions: props.moveTargets.map((target) => ({
              id: `under:${target.id}`,
              title: target.title,
            })),
          },
          {
            id: "delete",
            title: gt`Delete tasks`,
            image: "trash",
            attributes: { destructive: true },
          },
        ]}
        onPressAction={({ nativeEvent }) => {
          if (none) return;
          if (nativeEvent.event === "top") props.onRun((store, ids) => store.reorder(ids, {}));
          else if (nativeEvent.event.startsWith("under:"))
            props.onRun((store, ids) =>
              store.reorder(ids, { afterTaskId: nativeEvent.event.slice("under:".length) }),
            );
          else if (nativeEvent.event === "delete")
            Alert.alert(
              gt`${plural({ count: props.selected.length }, { one: gtPart`Delete ${n} task`, other: gtPart`Delete ${n} tasks` })}`,
              gt`The selected tasks and their schedules are deleted. This cannot be undone.`,
              [
                { text: gt`Cancel`, style: "cancel" },
                {
                  text: gt({ context: "button that confirms deleting" })`Delete`,
                  style: "destructive",
                  onPress: () => props.onRun((store, ids) => store.deleteTasks(ids)),
                },
              ],
            );
        }}
      >
        <RowControl
          outlined
          icon="more-horizontal"
          accessibilityLabel={gt`More bulk actions`}
          disabled={none}
        />
      </Menu>
      <RowControl
        outlined
        icon="close"
        accessibilityLabel={gt`Exit select mode`}
        onPress={props.onExit}
      />
    </View>
  );
}

/**
 * The desktop's list row: the title, then the project picker, Mark as done, Archive, Add to
 * queue, Schedule with its count, Open details and More, in that order. A done or archived task
 * offers Restore in place of Mark as done and Archive; in select mode a select toggle takes the
 * place of Open details and More, as on the desktop.
 */
const PlannerTaskRow = memo(function PlannerTaskRow(props: {
  readonly task: PlannerTask;
  readonly routines: boolean;
  readonly canEdit: boolean;
  readonly environmentId: EnvironmentId;
  readonly projects: readonly EnvironmentProject[];
  readonly project: EnvironmentProject | null;
  readonly progress: string | null;
  readonly queueDate: DateKey | null;
  readonly queueDateLabel: string;
  readonly moveTargets: readonly PlannerTask[];
  readonly selectMode: boolean;
  readonly selected: boolean;
  readonly onToggleSelected: () => void;
  readonly store: PlannerStore;
  readonly onOpen: () => void;
  /** Opens New task or New routine for one that goes right above or below this row. */
  readonly onCreateNear: (where: "above" | "under") => void;
}) {
  const gt = useGT();
  const largeText = useWindowDimensions().fontScale > 1.2;
  const { task, store } = props;
  const finished = isFinishedTask(task);
  const edit = props.canEdit && !task.id.startsWith("pending-");
  const statusLabel =
    task.status !== PERSON_OPEN_STATUS && task.status !== PERSON_DONE_STATUS ? task.status : null;
  const projectChip = (
    <RowControl
      outlined
      accessibilityLabel={gt`Project, ${{ project: props.project?.title ?? gt`Unknown project` }}`}
      disabled={!edit}
      picker
      wide
      leading={
        <TaskProjectBadge environmentId={props.environmentId} project={props.project} size={18} />
      }
      label={props.project?.title ?? gt`Unknown project`}
    />
  );
  const more = (
    <RowControl
      outlined
      icon="more-horizontal"
      accessibilityLabel={gt`More actions`}
      disabled={!edit}
    />
  );
  return (
    <View className="gap-2 px-5 py-3">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={task.title}
        accessibilityHint={gt`Opens the task`}
        onPress={props.onOpen}
        className="active:opacity-70"
      >
        <Text
          className={cn(
            "text-[16px] font-t3-medium leading-[21px]",
            finished ? "text-foreground-muted line-through" : "text-foreground",
          )}
        >
          {task.title}
        </Text>
      </Pressable>
      {/* One line: the project's name gives way to the buttons. Large text needs more lines. */}
      <View className={cn("-ml-1 flex-row items-center gap-1", largeText && "flex-wrap")}>
        {edit ? (
          <Menu
            style={{ flexShrink: 1, minWidth: 0 }}
            title={gt`Project`}
            actions={props.projects.map((project) => ({
              id: project.id,
              title: project.title,
              state: project.id === task.projectId ? ("on" as const) : ("off" as const),
            }))}
            onPressAction={({ nativeEvent }) => {
              if (nativeEvent.event !== task.projectId)
                void store.updateTask(task.id, { projectId: nativeEvent.event as ProjectId });
            }}
          >
            {projectChip}
          </Menu>
        ) : (
          projectChip
        )}
        {finished ? (
          <RowControl
            outlined
            icon="undo"
            accessibilityLabel={gt({ context: "button that unarchives the task" })`Restore`}
            disabled={!edit}
            onPress={() => void store.restore([task.id])}
          />
        ) : (
          <>
            <RowControl
              outlined
              icon="circle-check"
              accessibilityLabel={gt`Mark as done`}
              disabled={!edit}
              onPress={() => void store.markDone([task.id])}
            />
            <RowControl
              outlined
              icon="archive"
              accessibilityLabel={gt({ context: "button that archives the task" })`Archive`}
              disabled={!edit}
              onPress={() => void store.archive([task.id])}
            />
          </>
        )}
        {props.queueDate !== null ? (
          <RowControl
            outlined
            icon="list-plus"
            accessibilityLabel={gt`Add to queue for ${{ date: props.queueDateLabel }}`}
            disabled={!edit}
            onPress={() =>
              void store.addEntries({ taskIds: [task.id as TaskId], date: props.queueDate! })
            }
          />
        ) : null}
        <RowControl
          outlined
          icon="calendar"
          label={props.progress ?? undefined}
          accessibilityLabel={
            props.progress ? gt`Schedule (${{ progress: props.progress }})` : gt`Schedule`
          }
          onPress={props.onOpen}
        />
        {props.selectMode ? (
          <RowControl
            outlined
            icon={props.selected ? "circle-check" : "circle"}
            tintClassName={props.selected ? "accent-primary" : undefined}
            accessibilityLabel={props.selected ? gt`Deselect` : gt`Select`}
            accessibilityState={{ selected: props.selected }}
            onPress={props.onToggleSelected}
          />
        ) : (
          <>
            <RowControl
              outlined
              icon="expand-diagonal"
              accessibilityLabel={gt`Open details`}
              onPress={props.onOpen}
            />
            {edit ? (
              <Menu
                title={task.title}
                actions={[
                  {
                    id: "order",
                    title: "",
                    displayInline: true,
                    subactions: [
                      {
                        id: "above",
                        title: props.routines ? gt`Create routine above` : gt`Create task above`,
                      },
                      {
                        id: "under",
                        title: props.routines ? gt`Create routine below` : gt`Create task below`,
                      },
                      { id: "top", title: gt`Move to top` },
                      {
                        id: "below",
                        title: props.routines
                          ? gt`Move below another routine`
                          : gt`Move below another task`,
                        subactions: props.moveTargets.map((target) => ({
                          id: `below:${target.id}`,
                          title: target.title,
                        })),
                      },
                    ],
                  },
                  {
                    id: "delete",
                    title: props.routines ? gt`Delete routine` : gt`Delete task`,
                    attributes: { destructive: true },
                  },
                ]}
                onPressAction={({ nativeEvent }) => {
                  const id = nativeEvent.event;
                  if (id === "above" || id === "under") props.onCreateNear(id);
                  else if (id === "top") void store.reorder([task.id], {});
                  else if (id.startsWith("below:"))
                    void store.reorder([task.id], { afterTaskId: id.slice(6) });
                  else if (id === "delete")
                    Alert.alert(
                      props.routines ? gt`Delete routine` : gt`Delete task`,
                      gt`"${{ title: task.title }}" and its schedule are deleted. This cannot be undone.`,
                      [
                        { text: gt`Cancel`, style: "cancel" },
                        {
                          text: gt({ context: "button that confirms deleting" })`Delete`,
                          style: "destructive",
                          onPress: () => void store.deleteTasks([task.id]),
                        },
                      ],
                    );
                }}
              >
                {more}
              </Menu>
            ) : (
              more
            )}
          </>
        )}
      </View>
      {statusLabel ? (
        <Text className="self-start rounded-md bg-subtle px-1.5 py-px text-xs text-foreground-muted">
          {statusLabel}
        </Text>
      ) : null}
    </View>
  );
});

function GateNotice(props: {
  readonly gate: ReturnType<typeof plannerGate>;
  readonly routines: boolean;
}) {
  const gt = useGT();
  if (props.gate === "checking" || props.gate === "ready")
    return (
      <View className="items-center py-12">
        <AppActivityIndicator
          colorClassName="accent-icon"
          accessibilityLabel={gt`Loading the planner`}
        />
      </View>
    );
  const copy = {
    noEnvironment: {
      title: gt`Connect a computer`,
      detail: props.routines
        ? gt`Add an environment in Settings to see your routines.`
        : gt`Add an environment in Settings to see your tasks.`,
    },
    offline: {
      title: gt`Computer offline`,
      detail: gt`The computer with your tasks isn't reachable right now. The planner opens when it connects.`,
    },
    unavailable: {
      title: gt`Planner unavailable`,
      detail: gt`This computer runs an older Up.computer without the planner. Update it to plan your week here.`,
    },
    failed: { title: gt`Couldn't load tasks`, detail: "" },
  }[props.gate];
  return (
    <View className="px-8 py-12">
      <EmptyState title={copy.title} detail={copy.detail} variant="plain" />
    </View>
  );
}
