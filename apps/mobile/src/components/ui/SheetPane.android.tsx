import { View } from "react-native";

import { useFlatSheetChrome } from "../../features/layout/workspace/flatScreenChrome";
import type { SheetPaneProps } from "./SheetPane.types";
export type { SheetPaneProps } from "./SheetPane.types";

/** The root of a pane: the bar's color, so ScreenContent's card reads as set into it, or a sheet's. */
export function SheetPane(props: SheetPaneProps) {
  const inSheet = useFlatSheetChrome();
  return (
    <View collapsable={false} className={inSheet ? "flex-1 bg-sheet-solid" : "flex-1 bg-header"}>
      {props.children}
    </View>
  );
}
