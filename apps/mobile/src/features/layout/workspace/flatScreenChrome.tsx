import { createContext, use, type ReactNode } from "react";
import { Platform } from "react-native";

import { BottomSheetContext } from "../../../components/ui/BottomSheetContext";
import { RoutedFormSheetContext } from "../../../components/ui/RoutedFormSheetContext";
import type { MobileThemeVariables } from "../../../lib/mobileTheme";

/**
 * Up.computer: an Android page whose bar has no colour of its own because it floats over the page,
 * as on the main tabs: a Settings page, and a chat in split view.
 */
export const FlatScreenChromeContext = createContext(false);

export function FlatSettingsChrome(props: { readonly children: ReactNode }) {
  const inSheet = use(BottomSheetContext) || use(RoutedFormSheetContext);
  const flat = Platform.OS === "android" && !inSheet;
  return <FlatScreenChromeContext value={flat}>{props.children}</FlatScreenChromeContext>;
}

/** Up.computer: an Android sheet, whose bar and body share one colour as on every page. */
export function useFlatSheetChrome() {
  const inSheet = use(BottomSheetContext) || use(RoutedFormSheetContext);
  return Platform.OS === "android" && inSheet;
}

/** An Android bar's background: the header's, or the colour of the flat page or sheet under it. */
export function useBarClassName() {
  return use(FlatScreenChromeContext) ? undefined : "bg-sheet-solid";
}

/** The theme for a page of code: on Android bar and body share one colour, and the code too. */
export function codePageTheme(theme: MobileThemeVariables): MobileThemeVariables {
  return Platform.OS === "android"
    ? { ...theme, "--color-md-code-bg": theme["--color-sheet-solid"] }
    : theme;
}

/** How far a floating top bar covers the content under it; 0 where the bar is in flow. */
export const FloatingTopBarInsetContext = createContext(0);

/**
 * The room a scroll view leaves at its top so its content starts below an Android
 * floating top bar and scrolls under it. 0 elsewhere and in a sheet opened over such a page.
 */
export function useFloatingTopBarInset() {
  const top = use(FloatingTopBarInsetContext);
  const inSheet = use(BottomSheetContext) || use(RoutedFormSheetContext);
  return Platform.OS === "android" && !inSheet ? top : 0;
}
