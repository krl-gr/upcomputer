import { requireNativeView, requireOptionalNativeModule } from "expo";
import type { ViewProps } from "react-native";

interface ObserverProps extends ViewProps {
  readonly watching: boolean;
  readonly onClose: () => void;
}

function resolveObserver() {
  try {
    const module = requireOptionalNativeModule<{
      readonly ViewPrototypes?: { readonly T3NativeControls_SearchCloseObserver?: unknown };
    }>("T3NativeControls");
    if (!module?.ViewPrototypes?.T3NativeControls_SearchCloseObserver) return null;
    return requireNativeView<ObserverProps>("T3NativeControls", "SearchCloseObserver");
  } catch {
    return null;
  }
}
const Observer = resolveObserver();

/** Reports UIKit's own close button in an integrated search, which only blurs the search bar. */
export function SearchCloseObserver(props: {
  readonly watching: boolean;
  readonly onClose: () => void;
}) {
  return Observer ? (
    <Observer
      pointerEvents="none"
      watching={props.watching}
      onClose={() => props.onClose()}
      style={{ position: "absolute", width: 0, height: 0 }}
    />
  ) : null;
}
