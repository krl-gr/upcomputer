import { View } from "react-native";

import { useAppearancePreferences } from "../../features/settings/appearance/AppearancePreferencesProvider";

/**
 * Up.computer: a thin line along a sheet's top, as on the iPhone. Only in dark, where the sheet is
 * as dark as the page behind it.
 */
export function SheetEdge() {
  const { themeAppearance } = useAppearancePreferences();
  if (themeAppearance !== "dark") return null;
  return (
    <View
      pointerEvents="none"
      className="absolute inset-x-0 top-0 h-7 rounded-t-[28px] border border-b-0 border-foreground/15"
    />
  );
}
