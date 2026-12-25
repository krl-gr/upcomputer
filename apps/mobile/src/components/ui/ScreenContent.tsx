import { use, type ReactNode } from "react";
import { Platform, View, type LayoutChangeEvent } from "react-native";

import { ContentUnderBarsContext } from "../../features/bots/chat/contentUnderBars";
import { useAdaptiveWorkspaceLayout } from "../../features/layout/adaptive-workspace-context";
import { KeyboardPaddedBody } from "./KeyboardPaddedBody";
import { useFlatWorkspaceChrome } from "../../features/layout/workspace/flatWorkspaceChrome";
import {
  useFlatScreenChrome,
  useFlatSheetChrome,
} from "../../features/layout/workspace/flatScreenChrome";

const SURFACE_CLASS_NAMES = {
  sheet: "bg-sheet-solid",
  screen: "bg-screen",
  canvas: "bg-thread-canvas",
  drawer: "bg-drawer",
} as const;

/**
 * The body below a screen's AppBar. On Android it is the rounded card every pane and sheet
 * draws under its bar; a screen picks only the card's surface.
 */
export function ScreenContent({
  children,
  surface = "sheet",
  insetHorizontal,
  fitToContents = false,
  avoidsKeyboard = false,
  onLayout,
}: {
  readonly children: ReactNode;
  readonly surface?: keyof typeof SURFACE_CLASS_NAMES;
  /** Keeps the card off the window edge. Defaults to on wherever the workspace is split. */
  readonly insetHorizontal?: boolean;
  readonly fitToContents?: boolean;
  readonly avoidsKeyboard?: boolean;
  readonly onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const { layout } = useAdaptiveWorkspaceLayout();
  // Up.computer: under a phone bot chat's floating controls, and on a phone's main tabs, the body
  // runs full bleed, as on iOS. So do Settings' pages there, and every Android sheet.
  const underBars = use(ContentUnderBarsContext) !== null;
  const flatTab = useFlatWorkspaceChrome();
  const flatPage = useFlatScreenChrome();
  const inSheet = useFlatSheetChrome();
  const fullBleed = flatTab || flatPage || underBars;
  if (Platform.OS === "android" && fullBleed) {
    const size = fitToContents ? "shrink" : "flex-1";
    return (
      <View className={`${size} ${SURFACE_CLASS_NAMES[surface]}`} onLayout={onLayout}>
        {inSheet && avoidsKeyboard && !fitToContents ? (
          <KeyboardPaddedBody>{children}</KeyboardPaddedBody>
        ) : (
          children
        )}
      </View>
    );
  }
  if (Platform.OS !== "android") {
    return onLayout ? (
      <View className="flex-1" onLayout={onLayout}>
        {children}
      </View>
    ) : (
      children
    );
  }

  return (
    <View className={fitToContents ? "shrink bg-header" : "flex-1 bg-header"}>
      <View
        className={`overflow-hidden rounded-t-[28px] ${SURFACE_CLASS_NAMES[surface]}`}
        collapsable={false}
        onLayout={onLayout}
        style={{
          flexShrink: 1,
          flexGrow: fitToContents ? 0 : 1,
          flexBasis: fitToContents ? "auto" : 0,
          marginHorizontal: (insetHorizontal ?? layout.usesSplitView) ? 4 : 0,
        }}
      >
        {avoidsKeyboard && !fitToContents ? (
          <KeyboardPaddedBody>{children}</KeyboardPaddedBody>
        ) : (
          children
        )}
      </View>
    </View>
  );
}
