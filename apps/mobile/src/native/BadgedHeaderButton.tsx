import type { NativeStackHeaderItem } from "@react-navigation/native-stack";
import { Image, Pressable } from "react-native";

import { CountBadge } from "../components/ui/CountBadge";
import { useControlTheme } from "../components/ui/useControlTheme";

type HeaderButton = Extract<NativeStackHeaderItem, { type: "button" }>;

/** Whether `BadgedHeaderButton` draws the item: one with a count on an image icon. */
export function drawsBadge(item: HeaderButton) {
  return item.badge !== undefined && item.icon?.type === "image";
}

/** A header button with a count on its corner, which Screens 5's native bar items have no place for. */
export function BadgedHeaderButton({ item }: { readonly item: HeaderButton }) {
  const { colors } = useControlTheme();
  if (item.icon?.type !== "image") return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.accessibilityLabel ?? item.label}
      accessibilityState={{ disabled: Boolean(item.disabled) }}
      disabled={item.disabled}
      onPress={item.onPress}
      className="items-center justify-center active:opacity-60"
      style={{ width: 44, height: 44 }}
    >
      <Image
        source={item.icon.source}
        style={{ width: 24, height: 24, tintColor: colors["--color-foreground"] }}
      />
      <CountBadge count={Number(item.badge?.value ?? 0)} />
    </Pressable>
  );
}
