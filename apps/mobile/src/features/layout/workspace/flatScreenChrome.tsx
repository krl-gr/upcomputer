import { createContext, use, type ReactNode } from "react";
import { Platform } from "react-native";

import { BottomSheetContext } from "../../../components/ui/BottomSheetContext";
import { RoutedFormSheetContext } from "../../../components/ui/RoutedFormSheetContext";
import type { MobileThemeVariables } from "../../../lib/mobileTheme";
import { useAdaptiveWorkspaceLayout } from "../adaptive-workspace-context";

/**
 * Up.computer: a Settings page on an Android phone, whose bar has no colour of its own because it
 * floats over the page, as on the main tabs.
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

/**
 * Whether this bar and body share one colour, instead of a header band over a rounded card: on
 * every page of an Android phone, and in every Android sheet. Split view keeps the band and card.
 */
export function useFlatScreenChrome() {
  const { layout } = useAdaptiveWorkspaceLayout();
  const flatSheet = useFlatSheetChrome();
  return (Platform.OS === "android" && !layout.usesSplitView) || flatSheet;
}

/** An Android bar's background: the header's, or the colour of the flat page or sheet under it. */
export function useBarClassName() {
  const flat = useFlatScreenChrome();
  const floating = use(FlatScreenChromeContext);
  if (!flat) return "border-b border-header-border bg-header";
  return floating ? undefined : "bg-sheet-solid";
}

/** The theme for a page of code: where bar and body share one colour, the code shares it too. */
export function useCodePageTheme(theme: MobileThemeVariables): MobileThemeVariables {
  const flat = useFlatScreenChrome();
  return flat ? { ...theme, "--color-md-code-bg": theme["--color-sheet-solid"] } : theme;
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
