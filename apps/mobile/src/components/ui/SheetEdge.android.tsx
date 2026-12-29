import { useWindowDimensions, View } from "react-native";

import { useAppearancePreferences } from "../../features/settings/appearance/AppearancePreferencesProvider";

/** Material's widest bottom sheet. */
const SHEET_MAX_WIDTH = 640;

/**
 * Up.computer: a thin line along a sheet's top, as on the iPhone. Only in dark, where the sheet is
 * as dark as the page behind it. A sheet narrower than its window has the page at its sides too,
 * so there the line runs down them.
 */
export function SheetEdge() {
  const { themeAppearance } = useAppearancePreferences();
  const { width } = useWindowDimensions();
  if (themeAppearance !== "dark") return null;
  return (
    <View
      pointerEvents="none"
      className={
        width > SHEET_MAX_WIDTH
          ? "absolute inset-0 rounded-t-[28px] border border-b-0 border-foreground/30"
          : "absolute inset-x-0 top-0 h-7 rounded-t-[28px] border border-b-0 border-foreground/15"
      }
    />
  );
}
