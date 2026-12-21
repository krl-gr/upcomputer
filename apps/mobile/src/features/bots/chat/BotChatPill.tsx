import { Platform, Pressable, View } from "react-native";

import type { AppBarTitlePill } from "../../../components/ui/AppBar.types";
import { AppText as Text } from "../../../components/ui/AppText";
import { BOT_CHAT_CONTROL_HEIGHT } from "./botChatChrome";
import { ChromeCapsule } from "./ChromeCapsule";

const PILL_SHAPE = {
  height: BOT_CHAT_CONTROL_HEIGHT,
  borderRadius: BOT_CHAT_CONTROL_HEIGHT / 2,
  flexDirection: "row",
  alignItems: "center",
  gap: 8,
  paddingLeft: 12,
  paddingRight: 18,
  maxWidth: 240,
} as const;
// Android's floating controls share the roomier scale of its composer.
const ANDROID_PILL_SHAPE = {
  ...PILL_SHAPE,
  gap: 10,
  paddingLeft: 14,
  paddingRight: 20,
  maxWidth: 260,
} as const;

/** The bot's pill at the top of its chat on the phone: its face and name, opening its menu. */
export function BotChatPill(props: AppBarTitlePill) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      hitSlop={4}
      onPress={props.onPress}
      className="active:opacity-60"
    >
      <ChromeCapsule
        style={Platform.OS === "android" ? ANDROID_PILL_SHAPE : PILL_SHAPE}
        fallbackClassName="bg-subtle"
        isInteractive
      >
        <View className="shrink-0">{props.icon}</View>
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          className="shrink text-[17px] font-t3-medium text-header-foreground"
        >
          {props.label}
        </Text>
      </ChromeCapsule>
    </Pressable>
  );
}
