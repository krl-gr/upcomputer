import { View } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
} from "react-native-reanimated";

const STEP_TIMING = {
  duration: 240,
  easing: Easing.out(Easing.cubic),
  reduceMotion: ReduceMotion.System,
};

/** A thick, rounded download bar. It moves only when the progress changes. */
export function UpdateProgressBar(props: { readonly progress: number; readonly label: string }) {
  const fraction = Math.max(0, Math.min(1, props.progress));
  const width = useDerivedValue(() => withTiming(fraction, STEP_TIMING));
  const fillStyle = useAnimatedStyle(() => ({ width: `${Math.max(width.value, 0.03) * 100}%` }));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={props.label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }}
      className="h-2 overflow-hidden rounded-full bg-foreground/12"
    >
      <Animated.View className="h-2 rounded-full bg-primary" style={fillStyle} />
    </View>
  );
}
