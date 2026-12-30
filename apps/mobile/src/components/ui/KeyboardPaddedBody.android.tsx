import { type ReactNode, useEffect, useEffectEvent, useRef } from "react";
import { findNodeHandle, useWindowDimensions, View, type ViewInstance } from "react-native";
import {
  KeyboardControllerNative,
  KeyboardEvents,
  useReanimatedKeyboardAnimation,
} from "react-native-keyboard-controller";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";

/**
 * Shrinks a list's body above the keyboard so its last rows can scroll into view. The library's
 * KeyboardAvoidingView measures its place only when it is laid out: in a sheet that is still
 * sliding up, or one the keyboard lifts, that is lower than where it ends, and it hides too much.
 */
export function KeyboardPaddedBody(props: { readonly children: ReactNode }) {
  const body = useRef<ViewInstance>(null);
  const height = useRef(0);
  const { height: windowHeight } = useWindowDimensions();
  const { height: keyboard } = useReanimatedKeyboardAnimation();
  /** Where the body ends in the window, without the keyboard. */
  const end = useSharedValue(0);

  const place = async (last?: number): Promise<void> => {
    const tag = findNodeHandle(body.current);
    if (tag == null) return;
    const { y } = await KeyboardControllerNative.viewPositionInWindow(tag);
    end.set(y + height.current);
    if (y !== last) requestAnimationFrame(() => void place(y).catch(() => undefined));
  };
  const onKeyboard = useEffectEvent(() => void place().catch(() => undefined));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows a native sheet that moved since the body was laid out
  useEffect(() => {
    const subscriptions = (["keyboardWillShow", "keyboardDidShow"] as const).map((event) =>
      KeyboardEvents.addListener(event, onKeyboard),
    );
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);

  const padding = useAnimatedStyle(() => ({
    paddingBottom: Math.max(0, end.value - (windowHeight + keyboard.value)),
  }));
  return (
    <Animated.View
      ref={body}
      collapsable={false}
      className="flex-1"
      style={padding}
      onLayout={({ nativeEvent }) => {
        height.current = nativeEvent.layout.height;
        void place().catch(() => undefined);
      }}
    >
      {/* On a turn the keyboard can take more than the body has. Without height Android takes the
          focus from a field in it, and that ends the edit. */}
      <View collapsable={false} className="min-h-px flex-1">
        {props.children}
      </View>
    </Animated.View>
  );
}
