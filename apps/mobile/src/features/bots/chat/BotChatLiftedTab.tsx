import type { ReactNode } from "react";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import { SmokePuff } from "./SmokePuff";
import { BOT_CHAT_CONTROL_HEIGHT } from "./botChatChrome";
import { useBotChatSurface } from "./botChatSurface";
import type { BotChatTabDrag } from "./useBotChatTabDrag";

/**
 * The tab a finger holds, over the row, the composer and the chat, and the smoke it goes in. Drawn
 * outside the row so that the row can scroll under it without moving it.
 */
export function BotChatLiftedTab(props: {
  readonly drag: BotChatTabDrag;
  /** The tab a long press may be about to drag, with its look. It shows once the drag starts. */
  readonly tab: { readonly id: string; readonly look: ReactNode } | null;
}) {
  const { drag, tab } = props;
  return (
    <>
      {tab ? (
        <Lifted key={tab.id} drag={drag} id={tab.id}>
          {tab.look}
        </Lifted>
      ) : null}
      <SmokePuff place={drag.smokePlace} progress={drag.smoke} />
    </>
  );
}

function Lifted(props: {
  readonly drag: BotChatTabDrag;
  readonly id: string;
  readonly children: ReactNode;
}) {
  const { drag, id } = props;
  const { current } = drag;
  const surface = useBotChatSurface();
  const style = useAnimatedStyle(() => {
    const tab = current.value;
    if (tab === null || tab.id !== id) return HIDDEN;
    return {
      opacity: tab.opacity.at,
      transform: [{ translateX: tab.left }, { translateY: tab.top }, { scale: tab.scale.at }],
    };
  });
  // Its own surface over its content: a see-through tab would mix with the text under it.
  const paleStyle = useAnimatedStyle(() => {
    const tab = current.value;
    return { opacity: tab?.id === id ? tab.pale.at * PALEST : 0 };
  });
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="absolute top-0 left-0"
      style={style}
      onLayout={() => drag.ready.set(id)}
    >
      {props.children}
      <Animated.View style={[PALE_SHAPE, { backgroundColor: surface.fill }, paleStyle]} />
    </Animated.View>
  );
}

const PALEST = 0.6;
const PALE_SHAPE = {
  position: "absolute",
  top: 1,
  right: 1,
  bottom: 1,
  left: 1,
  borderRadius: BOT_CHAT_CONTROL_HEIGHT / 2,
} as const;
const HIDDEN = {
  opacity: 0,
  transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }],
};
