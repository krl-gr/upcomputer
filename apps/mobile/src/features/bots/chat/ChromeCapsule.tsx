import { GlassView, isGlassEffectAPIAvailable } from "expo-glass-effect";
import type { ReactNode } from "react";
import { Platform, View, type StyleProp, type ViewStyle } from "react-native";

import { useBotChatRaisedStyle } from "./botChatSurface";

/**
 * The surface of the bot chat's floating controls: the pill, the bar's current button, the
 * panel's active tab, "+" and the Tasks capsule. Liquid glass on iOS. On Android, the raised
 * surface the chat's composer shares: near white (a step above the screen in dark) with a
 * hairline edge and a soft shadow, which reads over content the way glass does.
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
  if (Platform.OS === "android") return <RaisedCapsule {...props} />;
  return (
    <View className={props.fallbackClassName} style={props.style}>
      {props.children}
    </View>
  );
}

function RaisedCapsule(props: {
  readonly style: StyleProp<ViewStyle>;
  readonly children: ReactNode;
}) {
  const raised = useBotChatRaisedStyle();
  return <View style={[raised, props.style]}>{props.children}</View>;
}
