import type { ReactNode } from "react";
import { View } from "react-native";

/**
 * Android's take on the iOS glass capsule: a Material standard icon button's 48dp target with no
 * container, or for the view select a 40dp tonal pill. The pressable around it draws the ripple.
 */
export function GlassCapsule(props: { readonly children: ReactNode; readonly wide?: boolean }) {
  if (props.wide) {
    return (
      <View className="h-10 flex-row items-center gap-1.5 rounded-full bg-subtle pl-3 pr-2.5">
        {props.children}
      </View>
    );
  }
  return <View className="size-12 items-center justify-center rounded-full">{props.children}</View>;
}
