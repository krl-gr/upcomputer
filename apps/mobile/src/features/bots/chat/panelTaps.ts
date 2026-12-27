import type { GestureResponderEvent } from "react-native";

/** A finger that moved further than this scrolls or drags; the messages count a tap the same way. */
const TAP_SLOP = 8;

/**
 * Touch handlers for a view that is told of every tap in it. They only watch: the button, row or
 * text under the finger still gets the tap. A scroll or a lifted row is not a tap: it moves, and
 * the system then takes the touch away.
 */
export function watchTaps(onTap: () => void) {
  let start: { readonly x: number; readonly y: number } | null = null;
  return {
    onTouchStart: ({ nativeEvent }: GestureResponderEvent) => {
      start =
        nativeEvent.touches.length > 1 ? null : { x: nativeEvent.pageX, y: nativeEvent.pageY };
    },
    onTouchMove: ({ nativeEvent }: GestureResponderEvent) => {
      if (start === null) return;
      if (Math.hypot(nativeEvent.pageX - start.x, nativeEvent.pageY - start.y) > TAP_SLOP)
        start = null;
    },
    onTouchEnd: () => {
      if (start !== null) onTap();
      start = null;
    },
    onTouchCancel: () => {
      start = null;
    },
  };
}
