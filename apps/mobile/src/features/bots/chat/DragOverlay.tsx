import type { ReactNode } from "react";
import { Platform, View } from "react-native";
import { FullWindowOverlay } from "react-native-screens";

import { OverlayPortal } from "../../../components/ui/OverlayPortal";

/**
 * Where a held tab or row is drawn. In split view (`over`) it moves from the panel's column to the
 * chat's, and each clips its own content, so there it lies over the whole window while it shows.
 */
export function DragOverlay(props: {
  readonly over: boolean;
  readonly shown: boolean;
  readonly children: ReactNode;
}) {
  if (!props.over) return props.children;
  if (!props.shown) return null;
  if (Platform.OS === "android") return <OverlayPortal>{props.children}</OverlayPortal>;
  return (
    <FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}>
      <View pointerEvents="none" className="absolute inset-0">
        {props.children}
      </View>
    </FullWindowOverlay>
  );
}
