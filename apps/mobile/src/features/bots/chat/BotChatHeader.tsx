import { GlassView, isGlassEffectAPIAvailable } from "expo-glass-effect";
import { Pressable, View } from "react-native";

import type { AppBarMenu, AppBarTitlePill } from "../../../components/ui/AppBar.types";
import { AppText as Text } from "../../../components/ui/AppText";
import { createNativeHeaderMenu } from "../../../components/ui/nativeHeaderMenu.ios";
import { Toolbar } from "../../../components/ui/Toolbar";
import { NativeStackScreenOptions } from "../../../native/StackHeader";

/**
 * A bot chat's bar on the phone: only the bot's pill, centered. Back and the side panel button
 * sit under the composer (BotChatBar), where a thumb reaches them. The open side panel takes the
 * whole screen above the composer, so the bar goes while it is open.
 */
export function BotChatHeader(props: {
  readonly title: string;
  readonly hidden: boolean;
  readonly pill: AppBarTitlePill;
  readonly activityMenu?: AppBarMenu | null;
}) {
  const { pill } = props;
  const title = <Pill {...pill} />;
  return (
    <>
      <NativeStackScreenOptions
        optionsVersion={[pill.label, pill.icon, props.hidden]}
        options={{
          headerShown: !props.hidden,
          headerBackVisible: false,
          // The chat's bar is an "editor" bar, which leads with its title. This one centers it.
          unstable_navigationItemStyle: "navigator",
          title: props.title,
          headerTitle: () => title,
        }}
      />
      {props.activityMenu && !props.hidden ? (
        <Toolbar placement="right">{createNativeHeaderMenu(props.activityMenu)}</Toolbar>
      ) : null}
    </>
  );
}

const PILL_SHAPE = {
  height: 44,
  borderRadius: 22,
  flexDirection: "row",
  alignItems: "center",
  gap: 8,
  paddingLeft: 12,
  paddingRight: 18,
  maxWidth: 240,
} as const;

function Pill(props: AppBarTitlePill) {
  const content = (
    <>
      <View className="shrink-0">{props.icon}</View>
      <Text
        numberOfLines={1}
        ellipsizeMode="tail"
        className="shrink text-[17px] font-t3-medium text-header-foreground"
      >
        {props.label}
      </Text>
    </>
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      hitSlop={4}
      onPress={props.onPress}
      className="active:opacity-60"
    >
      {isGlassEffectAPIAvailable() ? (
        <GlassView glassEffectStyle="regular" isInteractive style={PILL_SHAPE}>
          {content}
        </GlassView>
      ) : (
        <View className="bg-subtle" style={PILL_SHAPE}>
          {content}
        </View>
      )}
    </Pressable>
  );
}
