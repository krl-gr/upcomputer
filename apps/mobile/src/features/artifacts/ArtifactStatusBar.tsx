import { useIsFocused } from "@react-navigation/native";
import { Platform, StatusBar } from "react-native";

import { NativeStackScreenOptions } from "../../native/StackHeader";
import { useNativeLayoutMetrics } from "../../native/native-layout-metrics";
import { WorkspaceSlotOptionsContext } from "../../native/v5-workspace-context";
import { useAdaptiveWorkspaceLayout } from "../layout/adaptive-workspace-context";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";

/**
 * Keeps the iPhone's time and battery readable over an artifact, which draws under them in its own
 * colors. `dark` is null where the app's own background is there. Beside a list or on the Duo's side
 * bar the clock is not over the page, so it keeps the app's style, as on Android.
 */
export function ArtifactStatusBar(props: { readonly dark: boolean | null }) {
  const { themeAppearance } = useAppearancePreferences();
  const { layout } = useAdaptiveWorkspaceLayout();
  const sideBar = (useNativeLayoutMetrics()?.verticalBarEdge ?? "none") !== "none";
  const focused = useIsFocused();
  if (Platform.OS !== "ios") return null;
  const dark = (layout.usesSplitView || sideBar ? null : props.dark) ?? themeAppearance === "dark";
  return (
    <>
      {/* Release builds take the style from the route, not from the tab's own options. */}
      <WorkspaceSlotOptionsContext value={null}>
        <NativeStackScreenOptions options={{ statusBarStyle: dark ? "light" : "dark" }} />
      </WorkspaceSlotOptionsContext>
      {/* Development builds take it from here. */}
      {focused ? <StatusBar barStyle={dark ? "light-content" : "dark-content"} /> : null}
    </>
  );
}
