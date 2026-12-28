import { useEffectEvent, useRef, useState } from "react";
import { Gesture } from "react-native-gesture-handler";
import { runOnJS, useSharedValue, type SharedValue } from "react-native-reanimated";

/** How long a finger rests on a row before moving on lifts it rather than scrolls. */
const HOLD_MS = 220;
const LIFT_SLOP = 6;
const SCROLL_SLOP = 10;

/**
 * Hold a row of a list, then move, and it lifts. One gesture for the whole list, so the rows
 * stay as light as elsewhere: a row the finger comes down on calls `hold`. Holding without
 * moving is still a long press, which opens the row's menu.
 */
export function useHoldToDrag(input: {
  /** The finger, in the window, kept current while a row is lifted. */
  readonly point: { readonly x: SharedValue<number>; readonly y: SharedValue<number> };
  /** Where the list starts in the window, kept current from the touch. */
  readonly listLeft?: SharedValue<number>;
  /**
   * The list must stop scrolling while a row is held: a quick move would otherwise scroll it
   * too, and the scroll takes the finger away from the drag.
   */
  readonly onHoldChange: (holding: boolean) => void;
  readonly onLift: (x: number, y: number) => void;
  /** Let go here, or null when the system took the touch away. */
  readonly onEnd: (at: { readonly x: number; readonly y: number } | null) => void;
}) {
  const { point, listLeft } = input;
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const held = useSharedValue(false);
  /** Whether the gesture follows the touch. Once it has failed, a second finger still reaches a row. */
  const following = useSharedValue(false);
  const start = useSharedValue({ x: 0, y: 0 });
  const active = useSharedValue(false);
  const lift = useEffectEvent(input.onLift);
  const end = useEffectEvent(input.onEnd);
  const holdChange = useEffectEvent(input.onHoldChange);
  const [release] = useState(() => () => {
    clearTimeout(holdTimer.current);
    if (!held.get()) return;
    held.set(false);
    holdChange(false);
  });
  const [gesture] = useState(() => {
    const onLift = (x: number, y: number) => lift(x, y);
    const onEnd = (at: { readonly x: number; readonly y: number } | null) => end(at);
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
        start.value = { x: touch.absoluteX, y: touch.absoluteY };
        if (listLeft) listLeft.value = touch.absoluteX - touch.x;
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
        point.x.value = event.absoluteX;
        point.y.value = event.absoluteY;
      })
      .onFinalize((event, success) => {
        following.value = false;
        runOnJS(release)();
        if (!active.value) return;
        active.value = false;
        runOnJS(onEnd)(success ? { x: event.absoluteX, y: event.absoluteY } : null);
      });
  });
  const [hold] = useState(() => () => {
    clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(() => {
      if (!following.get()) return;
      held.set(true);
      holdChange(true);
    }, HOLD_MS);
  });
  return { gesture, hold };
}
