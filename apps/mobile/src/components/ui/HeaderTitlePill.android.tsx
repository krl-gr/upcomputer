import { Pressable, View } from "react-native";
import { useResolveClassNames } from "uniwind";

import { AppText } from "./AppText";
import type { AppBarTitlePill } from "./AppBar.types";

/** Material's top app bar with a leading 40dp avatar beside the title, the whole pair one target. */
export function HeaderTitlePill(props: AppBarTitlePill) {
  const ripple = useResolveClassNames("bg-subtle-strong");
  const content = (
    <>
      <View className="size-10 items-center justify-center">{props.icon}</View>
      <AppText textRole="title" numberOfLines={1} className="shrink text-header-foreground">
        {props.label}
      </AppText>
    </>
  );
  const className = "h-12 max-w-full flex-row items-center gap-3 self-start rounded-full pr-4";
  return props.onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      onPress={props.onPress}
      android_ripple={{ color: ripple.backgroundColor, foreground: true }}
      className={`${className} overflow-hidden`}
    >
      {content}
    </Pressable>
  ) : (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={props.label}
      className={className}
    >
      {content}
    </View>
  );
}
