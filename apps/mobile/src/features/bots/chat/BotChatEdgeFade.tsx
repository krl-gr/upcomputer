import { use } from "react";
import { Platform, View, type ViewStyle } from "react-native";
import Animated, { type AnimatedStyle } from "react-native-reanimated";

import { themeColorWithAlpha } from "../../../lib/mobileTheme";
import { useAppearancePreferences } from "../../settings/appearance/AppearancePreferencesProvider";
import { BotChatPanelContext } from "./botChatPanelContext";

/** How far an inset view's soft edge reaches in from the panel's chrome. */
export const BOT_CHAT_EDGE_FADE = 36;

/**
 * How much of the height of the composer and the bar the fade under them covers, from the screen's
 * edge. Content is fully clear again past it.
 */
export const BOT_CHAT_FADE_SHARE = 0.7;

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

/**
 * From the screen's bottom edge inward. Never solid: content stays faintly visible even right
 * behind the controls.
 */
const EDGE_STOPS: ReadonlyArray<Stop> = [
  [0, 0.88],
  [0.35, 0.84],
  [0.55, 0.7],
  [0.75, 0.4],
  [0.9, 0.15],
  [1, 0],
];

const BOTTOM_STOPS = [...EDGE_STOPS].reverse().map(([at, alpha]): Stop => [1 - at, alpha]);

/**
 * Light text through a dark fade reads far brighter than dark text through a light one at the
 * same alpha, so on Android's dark screens the edge under the composer and the tab row leaves
 * about half as much of the content showing, still never solid.
 */
const DARK_BOTTOM_STOPS = BOTTOM_STOPS.map(([at, alpha]): Stop => [
  at,
  Math.min(0.93, Math.round((1 - (1 - alpha) ** 2) * 100) / 100),
]);

const SOLID_BOTTOM_STOPS: ReadonlyArray<Stop> = [
  [0, 0],
  [0.12, 0.6],
  [0.2, 1],
  [1, 1],
];

/**
 * The soft edge content scrolls into under the composer and the bar, which float over it: clear
 * where the content is, softened toward the bottom edge. The caller animates its bottom and its
 * height, `BOT_CHAT_FADE_SHARE` of the composer's.
 */
export function BotChatBottomFade(props: {
  readonly style: AnimatedStyle<ViewStyle>;
  readonly solid?: boolean;
}) {
  const dark = useAppearancePreferences().themeAppearance === "dark";
  const fade = useScreenFade(
    props.solid
      ? SOLID_BOTTOM_STOPS
      : Platform.OS === "android" && dark
        ? DARK_BOTTOM_STOPS
        : BOTTOM_STOPS,
  );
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

/** The top fade ends a little below the controls, so it thins out under the title, not on it. */
const TOP_FADE_SHARE = 1.1;

/**
 * Strong behind the whole title, so a row that stops there doesn't clash with it, then soft.
 * Never solid: that row stays faintly visible.
 */
const TOP_STOPS: ReadonlyArray<Stop> = [
  [0, 0.9],
  [0.6, 0.9],
  [0.7, 0.88],
  [0.77, 0.79],
  [0.84, 0.57],
  [0.9, 0.31],
  [0.95, 0.11],
  [1, 0],
];

/**
 * The soft edge content scrolls into under a title or controls that float over its top, such as
 * the chat's bot pill or the panel's title row, which cover `cover` points of the screen's top.
 */
export function BotChatTopFade(props: { readonly cover: number; readonly solid?: boolean }) {
  const { cover, solid = false } = props;
  const height = solid ? cover + SOLID_EDGE : cover * TOP_FADE_SHARE;
  const fade = useScreenFade(solid ? solidStops(cover / height) : TOP_STOPS);
  return (
    <View
      pointerEvents="none"
      className="absolute top-0 right-0 left-0"
      style={[{ height }, fade]}
    />
  );
}

/**
 * Up.computer: on a wide Android window a page's text is as large as its title and runs the
 * length of the bar, so the two would read as one: there the bar is solid and only its edge fades.
 */
const SOLID_EDGE = 12;

const solidStops = (edge: number): ReadonlyArray<Stop> => [
  [0, 1],
  [edge, 1],
  [edge + (1 - edge) * 0.5, 0.45],
  [1, 0],
];

/** An inset view's edge: solid where the view meets the panel's chrome, clear `BOT_CHAT_EDGE_FADE` in. */
const INSET_TOP_STOPS: ReadonlyArray<Stop> = [
  [0, 1],
  [0.12, 0.97],
  [0.26, 0.84],
  [0.42, 0.56],
  [0.58, 0.26],
  [0.76, 0.06],
  [1, 0],
];
const INSET_BOTTOM_STOPS = [...INSET_TOP_STOPS]
  .reverse()
  .map(([at, alpha]): Stop => [1 - at, alpha]);

/**
 * Soft top and bottom edges for a view in the panel that can't run under its tabs and composer,
 * laid over the view's own frame. The browser's stream is one: it shows a remote page's viewport,
 * which has no insets to scroll under the controls with, so it sits between them and fades into
 * the panel at both ends instead of ending on a hard line. Nothing outside the panel.
 */
export function BotChatInsetEdges() {
  const inPanel = use(BotChatPanelContext) !== null;
  const top = useScreenFade(INSET_TOP_STOPS);
  const bottom = useScreenFade(INSET_BOTTOM_STOPS);
  if (!inPanel) return null;
  return (
    <>
      <View pointerEvents="none" className="absolute top-0 right-0 left-0" style={[EDGE, top]} />
      <View
        pointerEvents="none"
        className="absolute right-0 bottom-0 left-0"
        style={[EDGE, bottom]}
      />
    </>
  );
}

const EDGE = { height: BOT_CHAT_EDGE_FADE } as const;
