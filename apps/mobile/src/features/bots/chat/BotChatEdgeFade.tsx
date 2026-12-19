import { Platform, View, type ViewStyle } from "react-native";
import Animated, { type AnimatedStyle } from "react-native-reanimated";

import { themeColorWithAlpha } from "../../../lib/mobileTheme";
import { useAppearancePreferences } from "../../settings/appearance/AppearancePreferencesProvider";

/** How far past a floating control its fade reaches into the content. */
export const BOT_CHAT_EDGE_FADE = 36;

type Stop = readonly [at: number, alpha: number];

/** The screen's colour at these alphas down a view: stops close enough to read as one soft edge. */
function useScreenFade(stops: ReadonlyArray<Stop>): ViewStyle {
  const screen = useAppearancePreferences().themeVariables["--color-screen"];
  return {
    experimental_backgroundImage: `linear-gradient(to bottom, ${stops
      .map(([at, alpha]) => `${themeColorWithAlpha(screen, alpha)} ${Math.round(at * 1000) / 10}%`)
      .join(", ")})`,
  };
}

const BOTTOM_STOPS: ReadonlyArray<Stop> =
  Platform.OS === "android"
    ? // Android's taller composer and bar: solid by the composer's middle, so nothing shows
      // between the composer and the bar.
      [
        [0, 0],
        [0.06, 0.06],
        [0.12, 0.26],
        [0.18, 0.56],
        [0.26, 0.84],
        [0.36, 0.97],
        [0.46, 1],
        [1, 1],
      ]
    : [
        [0, 0],
        [0.08, 0.06],
        [0.16, 0.24],
        [0.24, 0.52],
        [0.38, 0.84],
        [0.54, 0.96],
        [0.72, 0.99],
        [1, 1],
      ];

/**
 * The soft edge content scrolls into under the composer and the bar, which float over it: clear
 * where the content is, the screen's colour by the bar. The caller animates its height and bottom.
 */
export function BotChatBottomFade(props: { readonly style: AnimatedStyle<ViewStyle> }) {
  const fade = useScreenFade(BOTTOM_STOPS);
  return (
    <Animated.View
      pointerEvents="none"
      className="absolute right-0 bottom-0 left-0"
      style={props.style}
    >
      {/* A plain View: Reanimated's Animated.View drops the gradient on Android. */}
      <View className="absolute inset-0" style={fade} />
    </Animated.View>
  );
}

/** Android's top edge is its bottom edge upside down: solid to the controls' middle, then the same ramp. */
const ANDROID_TOP_STOPS = [...BOTTOM_STOPS].reverse().map(([at, alpha]): Stop => [1 - at, alpha]);

/**
 * The same edge under controls that float over the content's top, such as the panel's tabs:
 * `cover` points of the screen's colour the controls stay readable on, then the fade.
 */
export function BotChatTopFade(props: { readonly cover: number }) {
  const height = props.cover + BOT_CHAT_EDGE_FADE;
  const edge = props.cover / height;
  const fade = useScreenFade(
    Platform.OS === "android"
      ? ANDROID_TOP_STOPS
      : [
          [0, 1],
          [edge * 0.52, 0.99],
          [edge * 0.88, 0.97],
          [edge, 0.88],
          [edge + (1 - edge) * 0.26, 0.56],
          [edge + (1 - edge) * 0.54, 0.24],
          [edge + (1 - edge) * 0.82, 0.06],
          [1, 0],
        ],
  );
  return (
    <View
      pointerEvents="none"
      className="absolute top-0 right-0 left-0"
      style={[{ height }, fade]}
    />
  );
}
