import { View } from "react-native";

import type { SheetPaneProps } from "./SheetPane.types";
export type { SheetPaneProps } from "./SheetPane.types";

/** The root of a pane, in the one colour its bar and body share. */
export function SheetPane(props: SheetPaneProps) {
  return (
    <View collapsable={false} className="flex-1 bg-sheet-solid">
      {props.children}
    </View>
  );
}
