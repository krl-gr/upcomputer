import { use, useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS, useSharedValue } from "react-native-reanimated";

import { useScreenReaderEnabled } from "../../../lib/screenReader";
import { BotChatPanelContext } from "./botChatPanelContext";
import {
  endTaskDrag,
  leaveTaskDrag,
  liftTask,
  taskDragPoint,
  TaskRowGrabContext,
} from "./botChatTaskDrag";
import type { DraggedItem } from "./draggedItem";

/** How long a finger rests on a row before moving on lifts it rather than scrolls. */
const HOLD_MS = 220;
const LIFT_SLOP = 6;
const SCROLL_SLOP = 10;
/** A list that scrolled this recently is still moving: the finger came down to stop it. */
const SCROLLING_MS = 100;

type ListOf = (scrollEnabled: boolean, onScroll?: () => void) => ReactNode;

/**
 * In a phone bot chat's panel, the Tasks or Artifacts list whose rows can be dragged to the composer: hold a
 * row, then move. One gesture for the whole list, so the rows stay as light as elsewhere.
 * With a screen reader on no row lifts: a finger drifting in its double-tap and hold would
 * otherwise close the row's menu.
 */
export function BotChatTaskListDrag(props: { readonly children: ListOf }) {
  const threadKey = use(BotChatPanelContext)?.threadKey;
  return threadKey === undefined ? (
    props.children(true)
  ) : (
    <DragArea threadKey={threadKey}>{props.children}</DragArea>
  );
}

function DragArea(props: { readonly threadKey: string; readonly children: ListOf }) {
  const { threadKey } = props;
  const screenReader = useScreenReaderEnabled();
  const touched = useRef<DraggedItem | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The list stops scrolling once a row is held: a quick move would otherwise scroll it too,
  // and the scroll takes the finger away from the drag.
  const [holding, setHolding] = useState(false);
  const held = useSharedValue(false);
  /** Whether the gesture follows the touch. Once it has failed, a second finger still reaches a row. */
  const following = useSharedValue(false);
  const scrolledAt = useRef(0);
  const start = useSharedValue({ x: 0, y: 0 });
  const active = useSharedValue(false);
  const lift = useEffectEvent((x: number, y: number) => {
    if (touched.current) liftTask(threadKey, touched.current, x, y);
  });
  const [release] = useState(() => () => {
    clearTimeout(holdTimer.current);
    held.set(false);
    setHolding(false);
  });
  const [gesture] = useState(() => {
    const onLift = (x: number, y: number) => lift(x, y);
    return Gesture.Pan()
      .manualActivation(true)
      .maxPointers(1)
      .shouldCancelWhenOutside(false)
      .onTouchesDown((event, manager) => {
        if (event.numberOfTouches > 1) {
          if (!active.value) manager.fail();
          return;
        }
        const touch = event.allTouches[0];
        if (!touch) return;
        following.value = true;
        held.value = false;
        start.value = { x: touch.absoluteX, y: touch.absoluteY };
      })
      .onTouchesMove((event, manager) => {
        const touch = event.allTouches[0];
        if (!touch || active.value) return;
        const { x, y } = start.value;
        const moved = Math.hypot(touch.absoluteX - x, touch.absoluteY - y);
        if (moved < (held.value ? LIFT_SLOP : SCROLL_SLOP)) return;
        if (!held.value) return manager.fail();
        active.value = true;
        manager.activate();
        runOnJS(onLift)(touch.absoluteX, touch.absoluteY);
      })
      .onUpdate((event) => {
        taskDragPoint.x.value = event.absoluteX;
        taskDragPoint.y.value = event.absoluteY;
      })
      .onFinalize((event, success) => {
        following.value = false;
        runOnJS(release)();
        if (!active.value) return;
        active.value = false;
        runOnJS(endTaskDrag)(success ? event.absoluteY : null);
      });
  });
  const [onScroll] = useState(() => () => {
    scrolledAt.current = Date.now();
  });
  const [grab] = useState(() => (item: DraggedItem) => {
    clearTimeout(holdTimer.current);
    if (Date.now() - scrolledAt.current < SCROLLING_MS) return;
    touched.current = item;
    holdTimer.current = setTimeout(() => {
      if (!following.get()) return;
      held.set(true);
      setHolding(true);
    }, HOLD_MS);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- another tab opened during a drag takes the list and its gesture away, so nothing else would end the drag
  useEffect(() => () => leaveTaskDrag(threadKey), [threadKey]);
  return (
    <TaskRowGrabContext value={screenReader ? null : grab}>
      <GestureDetector gesture={gesture}>
        <View collapsable={false} className="flex-1">
          {props.children(!holding, onScroll)}
        </View>
      </GestureDetector>
    </TaskRowGrabContext>
  );
}
