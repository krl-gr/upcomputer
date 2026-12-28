import type { ReactNode } from "react";
import { Platform } from "react-native";

import { useAdaptiveWorkspaceLayout } from "../adaptive-workspace-context";
import { FlatScreenChromeContext } from "./flatScreenChrome";
import { FloatingTopBar } from "./FloatingTopBar";

/** Up.computer: on Android in split view a chat's text scrolls under its title into a soft fade. */
export function SplitChatTopBar(props: { readonly bar: ReactNode; readonly children: ReactNode }) {
  const { layout } = useAdaptiveWorkspaceLayout();
  const floating = Platform.OS === "android" && layout.usesSplitView && Boolean(props.bar);
  return (
    <FloatingTopBar
      floating={floating}
      bar={<FlatScreenChromeContext value={floating}>{props.bar}</FlatScreenChromeContext>}
    >
      {props.children}
    </FloatingTopBar>
  );
}
