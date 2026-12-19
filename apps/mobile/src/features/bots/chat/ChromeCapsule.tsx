import { GlassView, isGlassEffectAPIAvailable } from "expo-glass-effect";
import type { ReactNode } from "react";
import { Platform, View, type StyleProp, type ViewStyle } from "react-native";

/**
 * The surface of the bot chat's floating controls: the pill, the bar's current button, the
 * panel's active tab, "+" and the Tasks capsule. Liquid glass on iOS. On Android, the app's
 * floating control surface (as the chat's scroll-to-bottom button): a translucent tonal fill
 * with a hairline edge and a soft shadow, which reads over content the way glass does.
 */
export function ChromeCapsule(props: {
  readonly style: StyleProp<ViewStyle>;
  /** iOS without the glass API: the surface it had before. */
  readonly fallbackClassName?: string;
  readonly isInteractive?: boolean;
  readonly children: ReactNode;
}) {
  if (isGlassEffectAPIAvailable()) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive={props.isInteractive} style={props.style}>
        {props.children}
      </GlassView>
    );
  }
  return (
    <View
      className={Platform.OS === "android" ? ANDROID_SURFACE : props.fallbackClassName}
      style={props.style}
    >
      {props.children}
    </View>
  );
}

const ANDROID_SURFACE = "border border-border bg-glass-fallback shadow-md shadow-black/10";
