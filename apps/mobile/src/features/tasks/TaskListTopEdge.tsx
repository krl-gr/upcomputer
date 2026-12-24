import { View } from "react-native";

import { themeColorWithAlpha } from "../../lib/mobileTheme";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";

const REACH = 14;

/**
 * What the Tasks list scrolls into under its title, `cover` points tall. Solid, unlike the bot
 * chat's light fade: rows showing through made the title unreadable.
 */
export function TaskListTopEdge(props: { readonly cover: number; readonly sidebar: boolean }) {
  const theme = useAppearancePreferences().themeVariables;
  const screen = theme[props.sidebar ? "--color-drawer" : "--color-screen"];
  const solid = themeColorWithAlpha(screen, 1);
  const height = props.cover + REACH;
  const fadeStart = (100 * (props.cover - 4)) / height;
  return (
    <View
      pointerEvents="none"
      className="absolute top-0 right-0 left-0"
      style={{
        height,
        experimental_backgroundImage: `linear-gradient(to bottom, ${solid} 0%, ${solid} ${fadeStart}%, ${themeColorWithAlpha(screen, 0)} 100%)`,
      }}
    />
  );
}
