import * as Haptics from "expo-haptics";
import { useState, type ReactNode } from "react";
import { Pressable, type PressableProps } from "react-native";
import Animated, { cubicBezier, Easing, FadeIn, ReduceMotion } from "react-native-reanimated";

import { useReduceMotionEnabled } from "../../lib/appState";
import { MOBILE_MOTION } from "../../lib/designTokens";

export const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);

// A fade carries no movement, so it stays with reduced motion on.
const PANEL_FADE = FadeIn.duration(150)
  .easing(Easing.bezier(0.23, 1, 0.32, 1))
  .reduceMotion(ReduceMotion.Never);

/** Fades its content in whenever the owner gives it a new `key`. */
export function FadeInPanel(props: { readonly children: ReactNode; readonly className?: string }) {
  return (
    <Animated.View entering={PANEL_FADE} className={props.className}>
      {props.children}
    </Animated.View>
  );
}

/** One color or icon choice: it presses in slightly and ticks when the choice changes. */
export function ChoiceCell(props: {
  readonly accessibilityLabel: string;
  readonly selected: boolean;
  readonly className: string;
  readonly children: ReactNode;
  readonly onSelect: () => void;
}) {
  const [pressed, setPressed] = useState(false);
  const reduceMotion = useReduceMotionEnabled();
  const press: Pick<PressableProps, "onPressIn" | "onPressOut" | "onPress"> = {
    onPressIn: () => setPressed(true),
    onPressOut: () => setPressed(false),
    onPress: () => {
      if (!props.selected) void Haptics.selectionAsync();
      props.onSelect();
    },
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel}
      accessibilityState={{ selected: props.selected }}
      className="size-[44px] android:size-12"
      {...press}
    >
      <Animated.View
        className={props.className}
        style={{
          transform: [{ scale: pressed && !reduceMotion ? 0.97 : 1 }],
          transitionProperty: "transform",
          transitionDuration: reduceMotion ? 0 : MOBILE_MOTION.adjust,
          transitionTimingFunction: EASE_OUT,
        }}
      >
        {props.children}
      </Animated.View>
    </Pressable>
  );
}
