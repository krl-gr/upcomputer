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

/** Flat on an Android phone's page; split view keeps the band and the card. */
export function FlatSettingsChrome(props: { readonly children: ReactNode }) {
  const { layout } = useAdaptiveWorkspaceLayout();
  const inSheet = use(BottomSheetContext) || use(RoutedFormSheetContext);
  const flat = Platform.OS === "android" && !layout.usesSplitView && !inSheet;
  return <FlatScreenChromeContext value={flat}>{props.children}</FlatScreenChromeContext>;
}

/** Up.computer: every Android sheet is one colour, as on iOS, with no band over a rounded card. */
export function useFlatSheetChrome() {
  const inSheet = use(BottomSheetContext) || use(RoutedFormSheetContext);
  return Platform.OS === "android" && inSheet;
}

/** Whether this bar and body share one colour: on a flat page, and in every Android sheet. */
export function useFlatScreenChrome() {
  const flatPage = use(FlatScreenChromeContext);
  const flatSheet = useFlatSheetChrome();
  return flatPage || flatSheet;
}

/** How far a floating top bar covers the content under it; 0 where the bar is in flow. */
export const FloatingTopBarInsetContext = createContext(0);

/**
 * The room a scroll view leaves at its top so its content starts below an Android phone's
 * floating top bar and scrolls under it. 0 elsewhere and in a sheet opened over such a page.
 */
export function useFloatingTopBarInset() {
  const top = use(FloatingTopBarInsetContext);
  const inSheet = use(BottomSheetContext) || use(RoutedFormSheetContext);
  return Platform.OS === "android" && !inSheet ? top : 0;
}
