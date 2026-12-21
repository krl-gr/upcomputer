import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { useResolveClassNames } from "uniwind";

import { useFloatingTopBarInset } from "./flatScreenChrome";

/**
 * Up.computer: a scroll view's content padding under an Android phone's floating top bar: the
 * bar's cover on top of the padding the view's own class and style give it. Undefined elsewhere.
 */
export function useFloatingTopBarPadding(
  className: string | undefined,
  style: StyleProp<ViewStyle>,
): ViewStyle | undefined {
  const top = useFloatingTopBarInset();
  // Resolves nothing where no bar floats, as on every iPhone screen.
  const classStyle = useResolveClassNames(top > 0 ? (className ?? "") : "");
  if (top === 0) return undefined;
  const own = StyleSheet.flatten([classStyle, style]) ?? {};
  const base = own.paddingTop ?? own.paddingVertical ?? own.padding;
  return { paddingTop: top + (typeof base === "number" ? base : 0) };
}
