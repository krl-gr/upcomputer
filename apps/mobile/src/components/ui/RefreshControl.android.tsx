import { use } from "react";
// oxlint-disable-next-line eslint/no-restricted-imports -- The wrapper every screen must use.
import { RefreshControl as NativeRefreshControl } from "react-native";
import { View, type RefreshControlProps } from "react-native";

import { BottomSheetContext } from "./BottomSheetContext";
import { useFloatingTopBarInset } from "../../features/layout/workspace/flatScreenChrome";

/**
 * A bottom sheet takes the pull at the top, and Material reads the swipe-refresh layout as unable
 * to scroll up, so the sheet collapses instead of scrolling back. Sheets get a plain wrapper that
 * keeps the layout style the scroll view hands its refresh control.
 */
export function RefreshControl(props: RefreshControlProps) {
  // Up.computer: the spinner comes down from under a floating top bar, not from behind it.
  const underBar = useFloatingTopBarInset();
  if (use(BottomSheetContext)) {
    return (
      <View collapsable={false} style={props.style}>
        {props.children}
      </View>
    );
  }
  return (
    <NativeRefreshControl
      {...props}
      progressViewOffset={props.progressViewOffset ?? (underBar || undefined)}
    />
  );
}
