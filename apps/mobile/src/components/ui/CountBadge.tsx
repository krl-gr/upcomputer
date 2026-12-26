import { View } from "react-native";

import { AppText as Text } from "./AppText";

/** A small count on the corner of a header button, such as how many filters are on. */
export function CountBadge(props: { readonly count: number }) {
  if (props.count === 0) return null;
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      className="absolute top-0.5 right-0.5 min-w-[18px] items-center rounded-full bg-primary px-1"
    >
      <Text
        allowFontScaling={false}
        className="text-[11px] leading-[18px] font-t3-bold tabular-nums text-primary-foreground"
      >
        {props.count}
      </Text>
    </View>
  );
}
