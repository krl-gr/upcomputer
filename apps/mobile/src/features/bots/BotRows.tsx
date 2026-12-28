import * as Haptics from "expo-haptics";
import { moveKey } from "@t3tools/tasks-client/bots/botOrder";
import { use, useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Reanimated, {
  makeMutable,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { isListScrolling } from "../../lib/list-scroll-activity";
import { useScreenReaderEnabled } from "../../lib/screenReader";
import { useHoldToDrag } from "../../lib/useHoldToDrag";
import { ListRowDragContext } from "../home/listRowDrag";
import { THREAD_LIST_ROW_LAYOUT } from "../threads/threadListAnimations";
import type { ShownBot } from "./botState";
import { useBotChatSurface } from "./chat/botChatSurface";

const LAND_MS = 160;
/** This close to the list's edge a lifted row scrolls it, by this much per frame. */
const EDGE = 56;
const EDGE_STEP = 8;
const FRAME_MS = 16;

/** The finger, in the window. One finger drags at a time. */
const point = { x: makeMutable(0), y: makeMutable(0) };

const NOT_LIFTED = { top: 0, min: 0, max: 0, height: 0, startY: 0, startScroll: 0 };

interface Drag {
  readonly key: string;
  /** The rows as they were when this one lifted. */
  readonly from: ReadonlyArray<string>;
  /** The rows as the finger has them now. */
  readonly keys: ReadonlyArray<string>;
}

export interface BotRowDrag {
  /** The finger came down on the row; absent where rows do not move. */
  readonly onTouchStart: (() => void) | undefined;
  readonly lifted: boolean;
  /** The same moves for a screen reader, one place at a time. */
  readonly moveUp: (() => void) | undefined;
  readonly moveDown: (() => void) | undefined;
}

export const botRowKey = ({ environmentId, bot }: ShownBot) => `${environmentId}:${bot.agent.id}`;

/**
 * The Bots section's rows, which the user drags into a new order: hold a row, then move. A
 * computer keeps the order of its own bots, so a row moves among those. With a screen reader on
 * no row lifts, as in the task list, and the rows offer the moves as actions.
 */
export function BotRows(props: {
  readonly bots: ReadonlyArray<ShownBot>;
  readonly canMove: (bot: ShownBot) => boolean;
  /** Puts the bot on the place of another bot of its computer. */
  readonly onMove: (bot: ShownBot, over: ShownBot) => void;
  readonly renderRow: (bot: ShownBot, drag: BotRowDrag) => ReactNode;
  readonly renderLifted: (bot: ShownBot) => ReactNode;
}) {
  const screenReader = useScreenReaderEnabled();
  const list = use(ListRowDragContext);
  const surface = useBotChatSurface();
  const byKey = new Map(props.bots.map((bot) => [botRowKey(bot), bot]));
  const keys = [...byKey.keys()];

  const [drag, setDrag] = useState<Drag | null>(null);
  // The drag's events can come faster than renders.
  const current = useRef<Drag | null>(null);
  const update = (next: Drag | null) => {
    current.current = next;
    setDrag(next);
  };
  const touched = useRef<string | null>(null);
  const rowHeight = useRef(0);
  const edgeTimer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const landTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lifted = useSharedValue(NOT_LIFTED);
  const scroll = useSharedValue(0);
  /** Where the row goes once let go; null while the finger has it. */
  const landing = useSharedValue<number | null>(null);
  const topOf = (row: typeof NOT_LIFTED, y: number, scrolled: number) => {
    "worklet";
    const top = row.top + y - row.startY + scrolled - row.startScroll;
    return Math.max(row.min, Math.min(row.max, top));
  };

  const moveTo = (index: number) => {
    const now = current.current;
    const over = now?.from[index];
    if (!now || over === undefined) return;
    const next = moveKey(now.from, now.key, over);
    if (next.indexOf(now.key) === now.keys.indexOf(now.key)) return;
    void Haptics.selectionAsync();
    update({ ...now, keys: next });
  };
  const scrollAtEdge = (direction: number) => {
    clearInterval(edgeTimer.current);
    if (direction === 0 || list === null) return;
    edgeTimer.current = setInterval(() => {
      const offset = list.scrollOffset();
      scroll.set(offset);
      list.scrollTo(offset + direction * EDGE_STEP);
    }, FRAME_MS);
  };

  const { gesture, hold } = useHoldToDrag({
    point,
    onHoldChange: (holding) => list?.holdScroll(holding),
    onLift: (x, y) => {
      const key = touched.current;
      const bot = key === null ? undefined : byKey.get(key);
      const height = rowHeight.current;
      if (key === null || bot === undefined || height === 0) return;
      clearTimeout(landTimer.current);
      const own = keys.flatMap((other, index) =>
        byKey.get(other)?.environmentId === bot.environmentId ? [index] : [],
      );
      const startScroll = list?.scrollOffset() ?? 0;
      point.x.set(x);
      point.y.set(y);
      scroll.set(startScroll);
      landing.set(null);
      lifted.set({
        top: keys.indexOf(key) * height,
        min: own[0]! * height,
        max: own.at(-1)! * height,
        height,
        startY: y,
        startScroll,
      });
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      update({ key, from: keys, keys });
    },
    onEnd: (at) => {
      clearInterval(edgeTimer.current);
      const row = lifted.get();
      if (current.current === null || row.height === 0) return;
      const top = topOf(row, at?.y ?? point.y.get(), scroll.get());
      if (at === null) update({ ...current.current, keys: current.current.from });
      else moveTo(Math.round(top / row.height));
      const { key, from, keys: dropped } = current.current;
      const to = dropped.indexOf(key);
      lifted.set(NOT_LIFTED);
      landing.set(top);
      landing.set(withTiming(to * row.height, { duration: LAND_MS }));
      const bot = byKey.get(key);
      const over = byKey.get(from[to]!);
      if (bot && over && over !== bot) props.onMove(bot, over);
      landTimer.current = setTimeout(() => update(null), LAND_MS);
    },
  });
  const [grab] = useState(() => (key: string) => {
    // A finger that comes down on a moving list stops it.
    if (isListScrolling()) return;
    touched.current = key;
    hold();
  });
  const onIndex = useEffectEvent(moveTo);
  const onEdge = useEffectEvent(scrollAtEdge);
  const [report] = useState(() => ({
    index: (index: number) => onIndex(index),
    edge: (direction: number) => onEdge(direction),
  }));
  useAnimatedReaction(
    () => {
      const row = lifted.value;
      return row.height === 0
        ? null
        : Math.round(topOf(row, point.y.value, scroll.value) / row.height);
    },
    (index, was) => {
      if (index !== null && was !== null && index !== was) runOnJS(report.index)(index);
    },
  );
  const viewTop = list?.top ?? 0;
  const viewBottom = list?.bottom ?? Number.POSITIVE_INFINITY;
  useAnimatedReaction(
    () => {
      const row = lifted.value;
      if (row.height === 0) return 0;
      const top = topOf(row, point.y.value, scroll.value);
      if (point.y.value < viewTop + EDGE && top > row.min) return -1;
      return point.y.value > viewBottom - EDGE && top < row.max ? 1 : 0;
    },
    (direction, was) => {
      if (was !== null && direction !== was) runOnJS(report.edge)(direction);
    },
    [viewTop, viewBottom],
  );
  const liftedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: landing.value ?? topOf(lifted.value, point.y.value, scroll.value) }],
  }));
  const [stopTimers] = useState(() => () => {
    clearInterval(edgeTimer.current);
    clearTimeout(landTimer.current);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the section can close or leave during a drag, which takes the gesture that would end it
  useEffect(() => stopTimers, [stopTimers]);

  // Bots that came or went during the drag stay out of its way.
  const shownKeys =
    drag === null
      ? keys
      : [
          ...drag.keys.filter((key) => byKey.has(key)),
          ...keys.filter((key) => !drag.keys.includes(key)),
        ];
  const liftedBot = drag === null ? undefined : byKey.get(drag.key);
  const moveBy = (bot: ShownBot, step: number) => {
    const over = byKey.get(keys[keys.indexOf(botRowKey(bot)) + step] ?? "");
    return over !== undefined && over.environmentId === bot.environmentId && props.canMove(bot)
      ? () => props.onMove(bot, over)
      : undefined;
  };
  return (
    <GestureDetector gesture={gesture}>
      <View collapsable={false}>
        {shownKeys.map((key) => {
          const bot = byKey.get(key)!;
          return (
            <Reanimated.View
              key={key}
              layout={drag === null ? undefined : THREAD_LIST_ROW_LAYOUT}
              style={drag?.key === key ? HIDDEN : undefined}
              onLayout={(event) => {
                rowHeight.current = event.nativeEvent.layout.height;
              }}
            >
              {props.renderRow(bot, {
                onTouchStart: !screenReader && props.canMove(bot) ? () => grab(key) : undefined,
                lifted: drag?.key === key,
                moveUp: moveBy(bot, -1),
                moveDown: moveBy(bot, 1),
              })}
            </Reanimated.View>
          );
        })}
        {liftedBot ? (
          <Reanimated.View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="absolute inset-x-0 top-0"
            style={liftedStyle}
          >
            <View
              className="absolute inset-x-2 inset-y-0 rounded-xl border-continuous"
              style={{
                backgroundColor: surface.fill,
                borderWidth: 1,
                borderColor: surface.edge,
                boxShadow: surface.lifted,
              }}
            />
            {props.renderLifted(liftedBot)}
          </Reanimated.View>
        ) : null}
      </View>
    </GestureDetector>
  );
}

const HIDDEN = { opacity: 0 } as const;
