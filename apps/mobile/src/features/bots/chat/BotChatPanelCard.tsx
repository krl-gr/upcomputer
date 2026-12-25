import { HeaderHeightContext } from "@react-navigation/elements";
import { isGlassEffectAPIAvailable } from "expo-glass-effect";
import type { ReactNode } from "react";
import { Platform, View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";

import { cn } from "../../../lib/cn";
import { useAppearancePreferences } from "../../settings/appearance/AppearancePreferencesProvider";
import { useBotChatRaisedStyle } from "./botChatSurface";
import { BOT_CHAT_COMPOSER_RADIUS, BOT_CHAT_GAP, gapOverComposer } from "./floatingControlLayout";

/** How wide the outline is, which the page keeps clear of. */
const OUTLINE = 1;

/**
 * A page in the bot chat's panel that is not the app's own, such as an artifact: a card over the
 * composer, as far from it as the composer is from the tabs, with the composer's corners and
 * outline. The app draws nothing over the page but the page's own controls.
 */
export function BotChatPanelCard(props: {
  /** Where the card starts, from the screen's top edge. */
  readonly top: number;
  readonly composerHeight: SharedValue<number>;
  readonly cardsHeight: SharedValue<number>;
  readonly children: ReactNode;
}) {
  const { composerHeight, cardsHeight } = props;
  // Follows the composer frame by frame as it grows with the message.
  const place = useAnimatedStyle(() => ({
    paddingBottom: composerHeight.value + gapOverComposer(cardsHeight.value),
  }));
  return (
    <Animated.View
      className="flex-1"
      style={[{ paddingTop: props.top, paddingHorizontal: BOT_CHAT_GAP }, place]}
    >
      <Outline>
        {/* What a bar covers of the page, which iOS reads from here: nothing. */}
        <HeaderHeightContext value={0}>{props.children}</HeaderHeightContext>
      </Outline>
    </Animated.View>
  );
}

const CARD = { flex: 1, borderRadius: BOT_CHAT_COMPOSER_RADIUS } as const;
const PAGE = { flex: 1, borderRadius: BOT_CHAT_COMPOSER_RADIUS - OUTLINE } as const;

/** The composer's edge and shadow: the raised surface's on Android, the glass's on iOS. */
function Outline(props: { readonly children: ReactNode }) {
  const raised = useBotChatRaisedStyle();
  const dark = useAppearancePreferences().themeAppearance === "dark";
  if (Platform.OS === "android") {
    return (
      <View style={[raised, CARD]}>
        <View className="overflow-hidden bg-screen" style={PAGE}>
          {props.children}
        </View>
      </View>
    );
  }
  const glass = isGlassEffectAPIAvailable();
  return (
    <View className="shadow-[0_6px_28px] shadow-adaptive-black-a15-a35" style={CARD}>
      {/* One color all around, on the view that clips the page: iOS then draws the edge as part of
          that view and moves it along as the keyboard resizes the card. */}
      <View
        className={cn(
          "overflow-hidden border bg-screen",
          glass ? undefined : "border-composer-border",
        )}
        style={[CARD, glass ? { borderColor: dark ? DARK_RIM : LIGHT_RIM } : null]}
      >
        {props.children}
      </View>
    </View>
  );
}

/**
 * The light along the edge of the iPhone's glass composer. Drawn, not glass: UIKit leaves glass out
 * under a view that fades in, as the panel does, and only this much of it would show around the page.
 */
const DARK_RIM = "rgba(255,255,255,0.24)";
const LIGHT_RIM = "#ffffff";
