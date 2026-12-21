import { createContext, use, type ReactNode } from "react";
import { SafeAreaInsetsContext, type EdgeInsets } from "react-native-safe-area-context";

import { ContentUnderBarsContext } from "../../bots/chat/contentUnderBars";
import { FloatingTopBarInsetContext } from "./flatScreenChrome";

/** The window's safe area where a page's own insets clear the floating tabs; null elsewhere. */
const WindowSafeAreaContext = createContext<EdgeInsets | null>(null);

/**
 * Up.computer: a page's safe area, which may clear the Android floating tabs, and the window's,
 * which a sheet opened over the page uses instead.
 */
export function PageSafeArea(props: {
  readonly value: EdgeInsets | null;
  readonly window: EdgeInsets | null;
  readonly children: ReactNode;
}) {
  return (
    <SafeAreaInsetsContext value={props.value}>
      <WindowSafeAreaContext value={props.window}>{props.children}</WindowSafeAreaContext>
    </SafeAreaInsetsContext>
  );
}

/**
 * Up.computer: an inline sheet's body, which is drawn over the window rather than under the
 * page's floating top bar or above its floating tabs, so it drops what those tell the page.
 */
export function SheetOverPage(props: { readonly children: ReactNode }) {
  const window = use(WindowSafeAreaContext);
  const underFloatingTopBar = use(FloatingTopBarInsetContext) > 0;
  let content = props.children;
  if (underFloatingTopBar) {
    content = (
      <ContentUnderBarsContext value={null}>
        <FloatingTopBarInsetContext value={0}>{content}</FloatingTopBarInsetContext>
      </ContentUnderBarsContext>
    );
  }
  if (window) {
    content = (
      <SafeAreaInsetsContext value={window}>
        <WindowSafeAreaContext value={null}>{content}</WindowSafeAreaContext>
      </SafeAreaInsetsContext>
    );
  }
  return content;
}
