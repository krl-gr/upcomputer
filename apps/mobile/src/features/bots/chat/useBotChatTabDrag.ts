import { useEffect, useEffectEvent, useState } from "react";
import { useWindowDimensions } from "react-native";
import type {
  GestureStateChangeEvent,
  GestureUpdateEvent,
  PanGestureHandlerEventPayload,
} from "react-native-gesture-handler";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, {
  Easing,
  runOnJS,
  runOnUI,
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useFrameCallback,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { BOT_CHAT_CONTROL_HEIGHT } from "./botChatChrome";
import {
  letGoOfTab,
  pickUpTab,
  stepTabDrag,
  type TabDrag,
  type TabRowLayout,
} from "./botChatTabDrag";
import type { TabDragZone } from "./floatingControlLayout";
import { SMOKE_MS, type SmokePlace } from "./SmokePuff";

/** How far the finger moves after the long press before it drags rather than opens the menu. */
const DRAG_SLOP = 10;
/** A frame that took longer than this counts as this long, so a stall never makes the tab leap. */
const LONGEST_FRAME = 0.05;

/** What the row does as a drag goes on. All of it runs after the fact: no drawing waits for it. */
export interface TabDragEvents {
  readonly onStart: (id: string) => void;
  readonly onZone: (id: string, zone: TabDragZone) => void;
  readonly onLetGo: (id: string, how: "landing" | "quoted" | "closed") => void;
  /** The tab lies in a new place, drawn there until the row has it there too. */
  readonly onLanded: (id: string, index: number) => void;
  /** The finger is up and the row draws every tab again. */
  readonly onDone: () => void;
}

/** Where the chat's composer is, for a tab or a list's row dragged to it. */
export interface BotChatComposerPlace {
  /** Its height above the screen's bottom edge, keyboard closed, with the cards above it. */
  readonly composerHeight: SharedValue<number>;
  readonly cardsHeight: SharedValue<number>;
  /** How much of that height slides under the keyboard. */
  readonly keyboardOffset: number;
  /** In split view, how wide the chat's column is, which ends where the panel starts. */
  readonly columnWidth?: number | undefined;
}

/**
 * Dragging a tab of the row under the composer. The finger, the row's scroll and the room between
 * the tabs advance together once a frame on the UI thread, so none can lag behind another.
 */
export function useBotChatTabDrag(
  place: BotChatComposerPlace & {
    /** In split view the row lies beside the composer, this far over the bottom edge. */
    readonly rowBesideBottom: number | undefined;
  },
  /** From the long press until the row draws every tab again. */
  active: boolean,
  events: TabDragEvents,
) {
  const { composerHeight, cardsHeight, keyboardOffset, columnWidth = 0, rowBesideBottom } = place;
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();
  const { height: keyboard } = useReanimatedKeyboardAnimation();
  const scroller = useAnimatedRef<Animated.ScrollView>();
  const row = useSharedValue<TabRowLayout>({ view: 0, lead: 0, ids: [], widths: {}, quotable: [] });
  const scroll = useSharedValue(0);
  const canLeave = useSharedValue(true);
  const current = useSharedValue<TabDrag | null>(null);
  /** The tab under a long press, before the finger moves on. */
  const held = useSharedValue<Parameters<typeof pickUpTab>[1] | null>(null);
  /** The row is being pulled past its start, which takes the finger from the tab under it. */
  const pulling = useSharedValue(false);
  /** The tab whose copy over the row is mounted, and can take over from the one in it. */
  const ready = useSharedValue<string | null>(null);
  const start = useSharedValue({ x: 0, y: 0 });
  const finger = useSharedValue({ x: 0, y: 0 });
  const smoke = useSharedValue(1);
  const smokePlace = useSharedValue<SmokePlace>({ x: 0, y: 0, width: 0 });

  const onStart = useEffectEvent((id: string) => events.onStart(id));
  const onZone = useEffectEvent((id: string, zone: TabDragZone) => events.onZone(id, zone));
  const onLetGo = useEffectEvent((id: string, how: "landing" | "quoted" | "closed") =>
    events.onLetGo(id, how),
  );
  const onLanded = useEffectEvent((id: string, index: number) => events.onLanded(id, index));
  const onDone = useEffectEvent(() => events.onDone());
  const onScroll = useAnimatedScrollHandler((event) => {
    // The drag knows the scroll it asked for; the event tells of an earlier frame.
    if (current.value === null) scroll.set(event.contentOffset.x);
  });

  const frames = useFrameCallback((frame) => {
    const tab = current.value;
    if (tab === null) return;
    const next = stepTabDrag(
      tab,
      row.value,
      finger.value,
      {
        left: rowBesideBottom === undefined ? 0 : tab.rowLeft - columnWidth,
        right: rowBesideBottom === undefined ? screenWidth : tab.rowLeft,
        rowBesideTop:
          rowBesideBottom === undefined
            ? undefined
            : screenHeight - rowBesideBottom - BOT_CHAT_CONTROL_HEIGHT,
        screenHeight,
        height: composerHeight.value,
        cardsHeight: cardsHeight.value,
        bottomInset: keyboardOffset,
        keyboardHeight: -keyboard.value,
      },
      canLeave.value,
      Math.min(LONGEST_FRAME, (frame.timeSincePreviousFrame ?? 16) / 1000),
    );
    if (next === tab) {
      if (tab.phase !== "removed") return;
      current.set(null);
      runOnJS(onDone)();
      return;
    }
    if (next.scroll !== tab.scroll) {
      scroll.set(next.scroll);
      scrollTo(scroller, next.scroll, 0, false);
    }
    if (next.zone !== tab.zone) runOnJS(onZone)(next.id, next.zone);
    const sunk = next.phase === "quoted" && next.opacity.at === 0 && next.ghost.at === 1;
    if (sunk || (next.phase === "landed" && next.slot === next.home)) {
      current.set(null);
      runOnJS(onDone)();
      return;
    }
    if (next.phase === "landed" && tab.phase !== "landed") runOnJS(onLanded)(next.id, next.slot);
    current.set(next);
  }, false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- runs the frame callback, which lives on the UI thread, only while a tab is held or on its way
  useEffect(() => {
    frames.setActive(active);
  }, [frames, active]);

  const [actions] = useState(() => ({
    /**
     * A long press on a tab, which may yet be dragged. False while another finger has one, or the
     * row is pulled: on the iPhone the press still counts down under a finger another gesture has.
     */
    hold: (id: string, event: GestureStateChangeEvent<PanGestureHandlerEventPayload>) => {
      "worklet";
      if (held.value !== null || current.value !== null || pulling.value) return false;
      start.set({ x: event.absoluteX, y: event.absoluteY });
      finger.set(start.value);
      held.set({ id, height: BOT_CHAT_CONTROL_HEIGHT, grab: { x: event.x, y: event.y } });
      return true;
    },
    move: (id: string, event: GestureUpdateEvent<PanGestureHandlerEventPayload>) => {
      "worklet";
      const tab = held.value;
      if (tab?.id !== id) return;
      finger.set({ x: event.absoluteX, y: event.absoluteY });
      if (current.value !== null || ready.value !== tab.id) return;
      const moved = Math.abs(finger.value.x - start.value.x) >= DRAG_SLOP;
      const up = start.value.y - finger.value.y >= DRAG_SLOP;
      if (!moved && !(up && canLeave.value)) return;
      current.set(pickUpTab(row.value, tab, start.value, scroll.value));
      if (current.value !== null) runOnJS(onStart)(tab.id);
    },
    release: (id: string, finished: boolean) => {
      "worklet";
      if (held.value?.id !== id) return;
      held.set(null);
      const tab = current.value;
      if (tab === null) {
        runOnJS(onDone)();
        return;
      }
      const next = letGoOfTab(tab, row.value, finished);
      if (next.phase === "closed") {
        const { left, top, width, height } = next;
        smokePlace.set({ x: left + width / 2, y: top + height / 2, width });
        smoke.set(0);
        smoke.set(withTiming(1, { duration: SMOKE_MS, easing: Easing.linear }));
      }
      current.set(next);
      runOnJS(onLetGo)(next.id, next.phase as "landing" | "quoted" | "closed");
    },
    /** The row has the tab in its new place: the row draws all of it again. */
    settle: () => {
      runOnUI(() => {
        "worklet";
        if (current.value === null) return;
        current.set(null);
        held.set(null);
        runOnJS(onDone)();
      })();
    },
    /**
     * The row no longer has the tab. One held or let go leaves its room to close, and its gesture
     * may end without a word, so nothing waits for that.
     */
    remove: (id: string) => {
      runOnUI(() => {
        "worklet";
        const tab = current.value;
        if (tab?.id === id) {
          held.set(null);
          current.set({ ...tab, phase: "removed" });
        } else if (held.value?.id === id) {
          held.set(null);
          runOnJS(onDone)();
        }
      })();
    },
  }));
  return {
    ...actions,
    scroller,
    onScroll,
    row,
    scroll,
    canLeave,
    current,
    held,
    pulling,
    ready,
    smoke,
    smokePlace,
  };
}

export type BotChatTabDrag = ReturnType<typeof useBotChatTabDrag>;
