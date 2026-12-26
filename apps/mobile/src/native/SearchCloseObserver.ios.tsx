import { requireNativeView, requireOptionalNativeModule } from "expo";
import { useImperativeHandle, useRef, type Ref } from "react";
import type { ViewProps } from "react-native";

import type { SearchCloseObserverCommands } from "./SearchCloseObserver";

interface ObserverProps extends ViewProps {
  readonly ref?: Ref<{ readonly watch: () => Promise<void> }>;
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

/**
 * Reports UIKit's own close button in an integrated search, which only blurs the search bar.
 * Call `watch` each time the search opens or is restored.
 */
export function SearchCloseObserver({
  ref,
  onClose,
}: {
  readonly ref?: Ref<SearchCloseObserverCommands>;
  readonly onClose: () => void;
}) {
  const nativeRef = useRef<{ readonly watch: () => Promise<void> }>(null);
  useImperativeHandle(ref, () => ({
    // The view can be gone before the command reaches it.
    watch: () => void nativeRef.current?.watch().catch(() => undefined),
  }));
  return Observer ? (
    <Observer
      ref={nativeRef}
      pointerEvents="none"
      onClose={() => onClose()}
      style={{ position: "absolute", width: 0, height: 0 }}
    />
  ) : null;
}
