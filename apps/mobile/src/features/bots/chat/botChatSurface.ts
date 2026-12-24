import type { BoxShadowValue, ViewStyle } from "react-native";

import { flattenThemeColor, themeColorWithAlpha } from "../../../lib/mobileTheme";
import { useAppearancePreferences } from "../../settings/appearance/AppearancePreferencesProvider";

/**
 * The colours of an Android phone bot chat's controls, from the theme: the raised surface the
 * composer and the floating controls share (near white in light, a step above the screen in
 * dark, with a hairline edge and a soft shadow).
 */
export function useBotChatSurface() {
  const { themeVariables: theme, themeAppearance } = useAppearancePreferences();
  const dark = themeAppearance === "dark";
  const screen = theme["--color-screen"];
  const foreground = theme["--color-foreground"];
  const fill = dark
    ? flattenThemeColor(themeColorWithAlpha(foreground, 0.075), screen)
    : flattenThemeColor(theme["--color-card"], screen);
  return {
    fill,
    edge: themeColorWithAlpha(foreground, dark ? 0.09 : 0.1),
    shadow: [
      {
        offsetX: 0,
        offsetY: 4,
        blurRadius: 20,
        color: dark ? "rgba(0, 0, 0, 0.55)" : "rgba(0, 0, 0, 0.07)",
      },
    ] satisfies BoxShadowValue[],
    /** Under something a finger holds above everything else. */
    lifted: [
      {
        offsetX: 0,
        offsetY: 10,
        blurRadius: 32,
        color: dark ? "rgba(0, 0, 0, 0.7)" : "rgba(0, 0, 0, 0.2)",
      },
    ] satisfies BoxShadowValue[],
  };
}

/** The raised surface as one style: fill, hairline edge and shadow. */
export function useBotChatRaisedStyle(): ViewStyle {
  const surface = useBotChatSurface();
  return {
    backgroundColor: surface.fill,
    borderWidth: 1,
    borderColor: surface.edge,
    boxShadow: surface.shadow,
  };
}
