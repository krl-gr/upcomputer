import { requireNativeView, requireOptionalNativeModule } from "expo";
import { View, type ViewProps } from "react-native";

interface WebPageEdgeProps extends ViewProps {
  readonly hidesTopEffect: boolean;
}

function resolveEdge() {
  try {
    const module = requireOptionalNativeModule<{
      readonly ViewPrototypes?: { readonly T3NativeControls_WebPageEdge?: unknown };
    }>("T3NativeControls");
    if (!module?.ViewPrototypes?.T3NativeControls_WebPageEdge) return null;
    return requireNativeView<WebPageEdgeProps>("T3NativeControls", "WebPageEdge");
  } catch {
    return null;
  }
}
const Edge = resolveEdge();

/** Wraps a web view; `hidesTopEffect` keeps iOS from laying the bar's blur over the page's top. */
export function WebPageEdge({ hidesTopEffect, ...props }: WebPageEdgeProps) {
  return Edge ? <Edge hidesTopEffect={hidesTopEffect} {...props} /> : <View {...props} />;
}
