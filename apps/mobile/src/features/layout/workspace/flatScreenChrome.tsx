import { createContext, use, type ReactNode } from "react";
import { Platform } from "react-native";

import { BottomSheetContext } from "../../../components/ui/BottomSheetContext";
import { RoutedFormSheetContext } from "../../../components/ui/RoutedFormSheetContext";
import { useAdaptiveWorkspaceLayout } from "../adaptive-workspace-context";

/**
 * Up.computer: a pushed screen whose bar and body share the screen's colour on an Android phone,
 * as the main tabs do, instead of a header band over a rounded card.
 */
export const FlatScreenChromeContext = createContext(false);

/** Flat on an Android phone's page; split view and sheets keep the band and the card. */
export function FlatSettingsChrome(props: { readonly children: ReactNode }) {
  const { layout } = useAdaptiveWorkspaceLayout();
  const inSheet = use(BottomSheetContext) || use(RoutedFormSheetContext);
  const flat = Platform.OS === "android" && !layout.usesSplitView && !inSheet;
  return <FlatScreenChromeContext value={flat}>{props.children}</FlatScreenChromeContext>;
}
