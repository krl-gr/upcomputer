import { use, useState, type ReactNode } from "react";
import { View } from "react-native";

import { useBarInset } from "../../../components/ui/useBarInset";
import { BotChatTopFade } from "../../bots/chat/BotChatEdgeFade";
import { ContentUnderBarsContext } from "../../bots/chat/contentUnderBars";
import { useAdaptiveWorkspaceLayout } from "../adaptive-workspace-context";
import { FloatingTopBarInsetContext, useFloatingTopBarInset } from "./flatScreenChrome";

/**
 * Up.computer: on Android's main tabs and Settings pages the bar floats over the content, which
 * scrolls under it into a light fade, or under a solid bar in a wide window. Elsewhere it stays in
 * flow. The content keeps its place in the tree, so a switch between the two keeps its state.
 */
export function FloatingTopBar(props: {
  readonly floating: boolean;
  readonly bar: ReactNode;
  readonly children: ReactNode;
}) {
  const estimate = useBarInset();
  const { layout } = useAdaptiveWorkspaceLayout();
  const [measured, setMeasured] = useState<number | null>(null);
  const parentUnderBars = use(ContentUnderBarsContext);
  const parentInset = use(FloatingTopBarInsetContext);
  const top = measured ?? estimate;
  return (
    <>
      {props.floating ? (
        // Drawn before the content, so it lifts itself over it.
        <View
          pointerEvents="box-none"
          className="absolute top-0 right-0 left-0"
          style={{ zIndex: 1 }}
          onLayout={(event) => setMeasured(event.nativeEvent.layout.height)}
        >
          <BotChatTopFade cover={top} solid={layout.usesSplitView} />
          {props.bar}
        </View>
      ) : (
        props.bar
      )}
      <ContentUnderBarsContext value={props.floating ? { top, bottom: 0 } : parentUnderBars}>
        <FloatingTopBarInsetContext value={props.floating ? top : parentInset}>
          {props.children}
        </FloatingTopBarInsetContext>
      </ContentUnderBarsContext>
    </>
  );
}

/** A list's first row of room, for a list under a floating top bar that pads no other way. */
export function FloatingTopBarSpacer() {
  const top = useFloatingTopBarInset();
  return top > 0 ? <View style={{ height: top }} /> : null;
}
