import { use, type ReactNode } from "react";
import { Platform, View, type LayoutChangeEvent } from "react-native";

import { ContentUnderBarsContext } from "../../features/bots/chat/contentUnderBars";
import { KeyboardPaddedBody } from "./KeyboardPaddedBody";
import { useFlatWorkspaceChrome } from "../../features/layout/workspace/flatWorkspaceChrome";
import { useFlatSheetChrome } from "../../features/layout/workspace/flatScreenChrome";

const SURFACE_CLASS_NAMES = {
  sheet: "bg-sheet-solid",
  screen: "bg-screen",
  canvas: "bg-thread-canvas",
  drawer: "bg-drawer",
} as const;

/**
 * The body below a screen's AppBar. On Android it runs full bleed in one colour with its bar, as
 * on iOS; a screen picks only the surface.
 */
export function ScreenContent({
  children,
  surface = "sheet",
  fitToContents = false,
  avoidsKeyboard = false,
  onLayout,
}: {
  readonly children: ReactNode;
  readonly surface?: keyof typeof SURFACE_CLASS_NAMES;
  readonly fitToContents?: boolean;
  readonly avoidsKeyboard?: boolean;
  readonly onLayout?: (event: LayoutChangeEvent) => void;
}) {
  // Up.computer: under floating controls the body takes no keyboard padding.
  const underBars = use(ContentUnderBarsContext) !== null;
  const flatTab = useFlatWorkspaceChrome();
  const inSheet = useFlatSheetChrome();
  if (Platform.OS !== "android") {
    return onLayout ? (
      <View className="flex-1" onLayout={onLayout}>
        {children}
      </View>
    ) : (
      children
    );
  }
  const padsKeyboard = avoidsKeyboard && (inSheet || !(flatTab || underBars));
  return (
    <View
      className={`${fitToContents ? "shrink" : "flex-1"} ${SURFACE_CLASS_NAMES[surface]}`}
      onLayout={onLayout}
    >
      {padsKeyboard && !fitToContents ? (
        <KeyboardPaddedBody>{children}</KeyboardPaddedBody>
      ) : (
        children
      )}
    </View>
  );
}
