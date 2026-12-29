import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { layoutDay, type CalendarItem } from "@t3tools/tasks-client/planner/calendarLayout";
import { dateOfKey, type DateKey } from "@t3tools/tasks-client/planner/dates";
import type { PlannerTask } from "@t3tools/tasks-client/planner/pendingOps";
import {
  minutesToPixels,
  parseTimeToMinutes,
  resizedDuration,
  slotAtOffset,
  slotToTime,
  SLOTS_IN_DAY,
} from "@t3tools/tasks-client/planner/time";
import type { TaskScheduleEntry } from "@t3tools/tasks-contracts/v1";
import { useGT } from "gt-react-native";
import { memo, useEffect, useEffectEvent, useRef, useState, type ComponentRef } from "react";
import { Animated, Pressable, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector, ScrollView } from "react-native-gesture-handler";

import { AppText as Text } from "../../../components/ui/AppText";
import { cn } from "../../../lib/cn";
import { EntryCard, type EntryCardLook, type EntryHandlers } from "./PlannerEntryCard";
import type { DayEntry } from "./plannerState";
import { formatHourLabel } from "./plannerText";

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
/** The hour labels' column. The desktop's is 72px with the minutes; the phone shows the hour. */
const TIME_COLUMN = 46;
/** Past this the days would be too narrow, so the hours stop growing. */
const HOUR_MAX_FONT_SCALE = 2;
/** How close to the grid's top or bottom edge a drag scrolls it, and how fast. */
const EDGE = 36;
const EDGE_STEP = 10;
/** How long a card is held before it lifts, clear of a scroll or a tap. */
const LIFT_MS = 300;

export interface CalendarDropTarget {
  readonly date: DateKey;
  readonly startTime: string;
}

function sameTarget(a: CalendarDropTarget | null, b: CalendarDropTarget | null) {
  if (a === null || b === null) return a === b;
  return a.date === b.date && a.startTime === b.startTime;
}

function minuteOfDay() {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

interface Frame {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

// The calendar opens where it was left, for the session (the desktop keeps it per device).
let rememberedScroll: number | null = null;

/**
 * The desktop's week calendar: 24 hours in quarter-hour slots, timed entries by their time with
 * overlapping ones side by side. Untimed entries stay in the queue view only. Hold a card to
 * move it to another time or day; drag its bottom edge to change the duration.
 */
export function WeekCalendar(props: {
  readonly days: ReadonlyArray<{ readonly date: DateKey; readonly entries: readonly DayEntry[] }>;
  readonly today: DateKey;
  readonly markedDate: DateKey;
  readonly onMark: (date: DateKey) => void;
  readonly projectById: ReadonlyMap<string, EnvironmentProject>;
  readonly look: EntryCardLook;
  readonly slotHeight: number;
  readonly defaultTaskDuration: number;
  readonly defaultRoutineDuration: number;
  readonly selectedIds: ReadonlySet<string>;
  readonly handlers: EntryHandlers;
  readonly onMoveEntry: (entry: TaskScheduleEntry, target: CalendarDropTarget) => void;
  readonly onResizeEntry: (entry: TaskScheduleEntry, durationMinutes: number) => void;
}) {
  const { slotHeight } = props;
  const height = SLOTS_IN_DAY * slotHeight;
  const hourScale = Math.min(HOUR_MAX_FONT_SCALE, Math.max(1, useWindowDimensions().fontScale));
  const timeColumn = Math.max(TIME_COLUMN, Math.ceil(8 + 32 * hourScale));
  const [nowMinute, setNowMinute] = useState(minuteOfDay);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- moves the current-time line once a minute
  useEffect(() => {
    const timer = setInterval(() => setNowMinute(minuteOfDay()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const viewport = useRef<ComponentRef<typeof View>>(null);
  const root = useRef<ComponentRef<typeof View>>(null);
  // Opens at 8:00, as the desktop, with room above the 8 AM label so it is not clipped.
  const [initialScroll] = useState(
    () => rememberedScroll ?? Math.max(0, minutesToPixels(8 * 60, slotHeight) - 14),
  );
  const scrollY = useRef(initialScroll);
  const frame = useRef<Frame | null>(null);
  const rootFrame = useRef<Frame | null>(null);
  const [preview, setPreview] = useState<CalendarDropTarget | null>(null);
  const [resizing, setResizing] = useState(false);
  const [lifted, setLifted] = useState<{
    readonly entry: TaskScheduleEntry;
    readonly task: PlannerTask | undefined;
    readonly width: number;
    readonly height: number;
  } | null>(null);
  const [overlay] = useState(() => new Animated.ValueXY());
  const drag = useRef<{
    entry: TaskScheduleEntry;
    grabX: number;
    grabY: number;
    x: number;
    y: number;
    timer: ReturnType<typeof setInterval> | null;
    target: CalendarDropTarget | null;
  } | null>(null);

  const measure = () => {
    viewport.current?.measureInWindow((x, y, width, frameHeight) => {
      frame.current = { x, y, width, height: frameHeight };
    });
    root.current?.measureInWindow((x, y, width, frameHeight) => {
      rootFrame.current = { x, y, width, height: frameHeight };
    });
  };
  const targetAt = (
    absoluteX: number,
    absoluteY: number,
    grabY: number,
  ): CalendarDropTarget | null => {
    const box = frame.current;
    if (!box || props.days.length === 0) return null;
    if (absoluteY < box.y - EDGE || absoluteY > box.y + box.height + EDGE) return null;
    const columnWidth = (box.width - timeColumn) / props.days.length;
    const column = Math.floor((absoluteX - box.x - timeColumn) / columnWidth);
    const date = props.days[Math.max(0, Math.min(props.days.length - 1, column))]!.date;
    const offsetY = absoluteY - grabY - box.y + scrollY.current;
    return { date, startTime: slotToTime(slotAtOffset(offsetY, height, slotHeight)) };
  };
  const show = (target: CalendarDropTarget | null) => {
    if (drag.current) drag.current.target = target;
    setPreview((current) => (sameTarget(current, target) ? current : target));
  };
  const follow = () => {
    const current = drag.current;
    const box = frame.current;
    if (!current || !box) return;
    // Near the top or bottom edge the grid scrolls under the finger, as dragging does on desktop.
    const by =
      current.y < box.y + EDGE ? -EDGE_STEP : current.y > box.y + box.height - EDGE ? EDGE_STEP : 0;
    if (by !== 0) {
      const next = Math.max(0, Math.min(height - box.height, scrollY.current + by));
      if (next !== scrollY.current) {
        scrollY.current = next;
        scroll.current?.scrollTo({ y: next, animated: false });
        show(targetAt(current.x, current.y, current.grabY));
      }
    }
  };
  const startFollowing = (
    entry: TaskScheduleEntry,
    grabX: number,
    grabY: number,
    x: number,
    y: number,
  ) => {
    measure();
    drag.current = { entry, grabX, grabY, x, y, timer: setInterval(follow, 16), target: null };
  };
  const stopFollowing = () => {
    if (drag.current?.timer) clearInterval(drag.current.timer);
    drag.current = null;
    setPreview(null);
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stops the edge-scroll timer if the calendar goes away mid-drag
  useEffect(
    () => () => {
      if (drag.current?.timer) clearInterval(drag.current.timer);
    },
    [],
  );

  const onDragStart = (
    item: CalendarItem<TaskScheduleEntry>,
    task: PlannerTask | undefined,
    event: { x: number; y: number; absoluteX: number; absoluteY: number },
    width: number,
  ) => {
    startFollowing(item.entry, event.x, event.y, event.absoluteX, event.absoluteY);
    setLifted({ entry: item.entry, task, width, height: item.position.height });
    onDragMove(event.absoluteX, event.absoluteY);
  };
  const onDragMove = (absoluteX: number, absoluteY: number) => {
    const current = drag.current;
    if (!current) return;
    current.x = absoluteX;
    current.y = absoluteY;
    const base = rootFrame.current ?? frame.current;
    overlay.setValue({
      x: absoluteX - current.grabX - (base?.x ?? 0),
      y: absoluteY - current.grabY - (base?.y ?? 0),
    });
    show(targetAt(absoluteX, absoluteY, current.grabY));
  };
  const onDragEnd = (cancelled: boolean) => {
    const target = drag.current?.target ?? null;
    const entry = drag.current?.entry ?? null;
    stopFollowing();
    setLifted(null);
    if (cancelled || !target || !entry) return;
    if (target.date !== entry.date || target.startTime !== entry.startTime)
      props.onMoveEntry(entry, target);
  };
  const liftedCount =
    lifted && props.look.selectMode && props.selectedIds.has(lifted.entry.id)
      ? props.selectedIds.size
      : 1;

  return (
    <View ref={root} collapsable={false} onLayout={measure} className="flex-1">
      <View className="flex-row border-b border-border-subtle">
        <View style={{ width: timeColumn }} />
        {props.days.map((day) => (
          <DayHeader
            key={day.date}
            date={day.date}
            today={day.date === props.today}
            marked={day.date === props.markedDate}
            locale={props.look.locale}
            onMark={props.onMark}
          />
        ))}
      </View>
      <View ref={viewport} collapsable={false} onLayout={measure} className="flex-1">
        <ScrollView
          ref={scroll}
          // A lifted or resizing card owns the finger; the grid only moves by the edge scroll.
          scrollEnabled={lifted === null && !resizing}
          contentOffset={{ x: 0, y: initialScroll }}
          scrollEventThrottle={32}
          onScroll={(event) => {
            scrollY.current = event.nativeEvent.contentOffset.y;
            rememberedScroll = scrollY.current;
          }}
          showsVerticalScrollIndicator={false}
        >
          <View className="flex-row" style={{ height }}>
            <View style={{ width: timeColumn }}>
              {HOURS.map((hour) => (
                <Text
                  key={hour}
                  numberOfLines={1}
                  maxFontSizeMultiplier={HOUR_MAX_FONT_SCALE}
                  className="absolute right-1.5 text-[11px] tabular-nums text-foreground-muted"
                  style={{ top: hour === 0 ? 2 : hour * 4 * slotHeight - 7 * hourScale }}
                >
                  {formatHourLabel(hour, props.look.locale)}
                </Text>
              ))}
            </View>
            {props.days.map((day) => (
              <CalendarColumn
                key={day.date}
                day={day}
                today={day.date === props.today}
                nowMinute={nowMinute}
                preview={preview?.date === day.date ? preview.startTime : null}
                liftedId={lifted?.entry.id ?? null}
                projectById={props.projectById}
                look={props.look}
                slotHeight={slotHeight}
                defaultTaskDuration={props.defaultTaskDuration}
                defaultRoutineDuration={props.defaultRoutineDuration}
                selectedIds={props.selectedIds}
                handlers={props.handlers}
                onDragStart={onDragStart}
                onDragMove={onDragMove}
                onDragEnd={onDragEnd}
                onResizingChange={setResizing}
                onResizeEntry={props.onResizeEntry}
              />
            ))}
          </View>
        </ScrollView>
      </View>
      {lifted ? (
        <Animated.View
          pointerEvents="none"
          className="absolute rounded-lg shadow-lg"
          style={{
            left: 0,
            top: 0,
            width: lifted.width,
            transform: overlay.getTranslateTransform(),
          }}
        >
          <EntryCard
            entry={lifted.entry}
            task={lifted.task}
            project={lifted.task ? (props.projectById.get(lifted.task.projectId) ?? null) : null}
            look={props.look}
            selected
            handlers={props.handlers}
            boxHeight={Math.max(28, lifted.height)}
            boxWidth={lifted.width}
          />
          {liftedCount > 1 ? (
            <View className="absolute -bottom-2 -right-2 rounded-full bg-primary px-2 py-0.5">
              <Text className="text-[12px] font-t3-bold tabular-nums text-primary-foreground">
                {liftedCount}
              </Text>
            </View>
          ) : null}
        </Animated.View>
      ) : null}
    </View>
  );
}

/** The day's label, as in the queue: the weekday and the date, the marked day's in a badge. */
function DayHeader(props: {
  readonly date: DateKey;
  readonly today: boolean;
  readonly marked: boolean;
  readonly locale: string;
  readonly onMark: (date: DateKey) => void;
}) {
  const gt = useGT();
  const day = dateOfKey(props.date);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: props.marked }}
      accessibilityLabel={day.toLocaleDateString(props.locale, {
        weekday: "long",
        month: "long",
        day: "numeric",
      })}
      accessibilityHint={gt`Marks the day that Add to queue adds to`}
      onPress={() => props.onMark(props.date)}
      className="min-w-0 flex-1 flex-row flex-wrap items-center justify-center gap-1 border-l border-border-subtle px-1 py-2 active:opacity-70"
    >
      {props.today ? null : <View className="absolute inset-0 bg-border opacity-20" />}
      <Text className="text-[13px] font-t3-bold text-foreground">
        {day.toLocaleDateString(props.locale, { weekday: "short" })}
      </Text>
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
  );
}

type DragStart = (
  item: CalendarItem<TaskScheduleEntry>,
  task: PlannerTask | undefined,
  event: { x: number; y: number; absoluteX: number; absoluteY: number },
  width: number,
) => void;

const CalendarColumn = memo(function CalendarColumn(props: {
  readonly day: { readonly date: DateKey; readonly entries: readonly DayEntry[] };
  readonly today: boolean;
  readonly nowMinute: number;
  readonly preview: string | null;
  readonly liftedId: string | null;
  readonly projectById: ReadonlyMap<string, EnvironmentProject>;
  readonly look: EntryCardLook;
  readonly slotHeight: number;
  readonly defaultTaskDuration: number;
  readonly defaultRoutineDuration: number;
  readonly selectedIds: ReadonlySet<string>;
  readonly handlers: EntryHandlers;
  readonly onDragStart: DragStart;
  readonly onDragMove: (absoluteX: number, absoluteY: number) => void;
  readonly onDragEnd: (cancelled: boolean) => void;
  readonly onResizingChange: (active: boolean) => void;
  readonly onResizeEntry: (entry: TaskScheduleEntry, durationMinutes: number) => void;
}) {
  const { slotHeight } = props;
  const [width, setWidth] = useState(0);
  const tasks = new Map(props.day.entries.map(({ entry, task }) => [entry.id, task]));
  const items = layoutDay(
    props.day.entries.map(({ entry }) => entry),
    (entry) =>
      tasks.get(entry.id)?.kind === "routine"
        ? props.defaultRoutineDuration
        : props.defaultTaskDuration,
    slotHeight,
  );
  const previewMinute = parseTimeToMinutes(props.preview);
  return (
    <View
      className="flex-1 border-l border-border-subtle"
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {props.today ? null : <View className="absolute inset-0 bg-border opacity-20" />}
      {HOURS.map((hour) =>
        hour === 0 ? null : (
          <View
            key={hour}
            className="absolute inset-x-0 h-px bg-border-subtle"
            style={{ top: hour * 4 * slotHeight }}
          />
        ),
      )}
      {items.map((item) => {
        const task = tasks.get(item.entry.id);
        const itemWidth = (width * item.position.widthPct) / 100;
        return (
          <CalendarEntry
            key={item.entry.id}
            item={item}
            task={task}
            project={task ? (props.projectById.get(task.projectId) ?? null) : null}
            look={props.look}
            slotHeight={slotHeight}
            left={(width * item.position.leftPct) / 100}
            width={itemWidth}
            selected={props.selectedIds.has(item.entry.id)}
            lifted={props.liftedId === item.entry.id}
            handlers={props.handlers}
            onDragStart={props.onDragStart}
            onDragMove={props.onDragMove}
            onDragEnd={props.onDragEnd}
            onResizingChange={props.onResizingChange}
            onResizeEntry={props.onResizeEntry}
          />
        );
      })}
      {props.today ? (
        <View
          pointerEvents="none"
          className="absolute inset-x-0 z-20 h-0.5 bg-danger-foreground opacity-75"
          style={{ top: minutesToPixels(props.nowMinute, slotHeight) }}
        />
      ) : null}
      {previewMinute !== null ? (
        <View
          pointerEvents="none"
          className="absolute inset-x-0 z-20 border-t border-primary"
          style={{ top: minutesToPixels(previewMinute, slotHeight), height: slotHeight }}
        >
          <View className="absolute inset-0 bg-primary opacity-15" />
        </View>
      ) : null}
    </View>
  );
});

/** A timed card in its box: held, it moves; its bottom edge changes the duration. */
const CalendarEntry = memo(function CalendarEntry(props: {
  readonly item: CalendarItem<TaskScheduleEntry>;
  readonly task: PlannerTask | undefined;
  readonly project: EnvironmentProject | null;
  readonly look: EntryCardLook;
  readonly slotHeight: number;
  readonly left: number;
  readonly width: number;
  readonly selected: boolean;
  readonly lifted: boolean;
  readonly handlers: EntryHandlers;
  readonly onDragStart: DragStart;
  readonly onDragMove: (absoluteX: number, absoluteY: number) => void;
  readonly onDragEnd: (cancelled: boolean) => void;
  readonly onResizingChange: (active: boolean) => void;
  readonly onResizeEntry: (entry: TaskScheduleEntry, durationMinutes: number) => void;
}) {
  const gt = useGT();
  const { item, look } = props;
  const { entry, position } = item;
  const [resizeHeight, setResizeHeight] = useState<number | null>(null);
  const boxHeight = resizeHeight ?? position.height;
  const pending = entry.id.startsWith("pending-entry-");
  const movable = look.canEdit && !pending && (!look.selectMode || props.selected);
  // Short cards (< 28pt) have no separate bottom edge for a finger; use Set time & duration there.
  const resizable = look.canEdit && !pending && !look.selectMode && boxHeight >= 28;

  const start = useEffectEvent(
    (event: { x: number; y: number; absoluteX: number; absoluteY: number }) =>
      props.onDragStart(item, props.task, event, props.width - 2),
  );
  const move = useEffectEvent((x: number, y: number) => props.onDragMove(x, y));
  const end = useEffectEvent((cancelled: boolean) => props.onDragEnd(cancelled));
  const resizing = useRef<{ height: number; duration: number } | null>(null);
  const resizeStart = useEffectEvent(() => {
    resizing.current = { height: position.height, duration: item.duration };
    setResizeHeight(position.height);
    props.onResizingChange(true);
  });
  const resizeMove = useEffectEvent((dy: number) => {
    const from = resizing.current;
    if (!from) return;
    from.duration = resizedDuration(from.height, dy, props.slotHeight);
    setResizeHeight(minutesToPixels(from.duration, props.slotHeight));
  });
  const resizeEnd = useEffectEvent((cancelled: boolean) => {
    const from = resizing.current;
    resizing.current = null;
    setResizeHeight(null);
    props.onResizingChange(false);
    if (!cancelled && from && from.duration !== item.duration)
      props.onResizeEntry(entry, from.duration);
  });
  // Built once, so a re-render mid-drag never swaps the gesture under the finger. The worklets
  // plugin copies what the callbacks close over, so they read live props through effect events.
  const [dragGestures] = useState(() => ({
    movable: Gesture.Pan()
      .activateAfterLongPress(LIFT_MS)
      .shouldCancelWhenOutside(false)
      .runOnJS(true)
      .onStart((event) => start(event))
      .onUpdate((event) => move(event.absoluteX, event.absoluteY))
      .onFinalize((_event, success) => end(!success)),
    fixed: Gesture.Pan().enabled(false),
  }));
  const dragGesture = movable ? dragGestures.movable : dragGestures.fixed;
  const [resizeGesture] = useState(() =>
    Gesture.Pan()
      .activeOffsetY([-3, 3])
      .failOffsetX([-16, 16])
      .shouldCancelWhenOutside(false)
      .runOnJS(true)
      .onStart(() => resizeStart())
      .onUpdate((event) => resizeMove(event.translationY))
      .onFinalize((_event, success) => resizeEnd(!success)),
  );
  return (
    <View
      className="absolute px-px"
      style={{
        top: position.top,
        left: props.left,
        width: props.width,
        height: boxHeight,
        zIndex: 10 + position.laneIndex,
      }}
    >
      <GestureDetector gesture={dragGesture}>
        <View collapsable={false}>
          <EntryCard
            entry={entry}
            task={props.task}
            project={props.project}
            look={look}
            selected={props.selected}
            handlers={props.handlers}
            boxHeight={boxHeight}
            boxWidth={props.width}
            lifted={props.lifted}
          />
        </View>
      </GestureDetector>
      {resizable ? (
        <GestureDetector gesture={resizeGesture}>
          <View
            collapsable={false}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={gt`Drag to change the duration`}
            hitSlop={{ bottom: 6 }}
            className="absolute inset-x-1 bottom-0 h-2.5 items-center justify-end pb-0.5"
          >
            <View className="h-[2.5px] w-5 rounded-full bg-foreground-muted opacity-35" />
          </View>
        </GestureDetector>
      ) : null}
    </View>
  );
});
