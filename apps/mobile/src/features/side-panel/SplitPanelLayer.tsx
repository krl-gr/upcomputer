import { useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";

import {
  COMPOSER_BOTTOM_GUTTER,
  useComposerBottomInset,
  useComposerChrome,
} from "../../components/ComposerSurface";
import { BotChatTabStrip } from "../bots/chat/BotChatBar";
import { BOT_CHAT_BAR_HEIGHT } from "../bots/chat/botChatChrome";
import { BotChatPanelContext } from "../bots/chat/botChatPanelContext";
import { StillKeyboard } from "../bots/chat/BotChatPanelLayer";
import { COMPOSER_CAPSULE_INSET } from "../bots/chat/floatingControlLayout";
import { watchTaps } from "../bots/chat/panelTaps";
import { readSplitPanelChat, useSplitPanelChat } from "./splitPanelChat";

/** The composer's one row of controls, without the padding `useComposerChrome` gives it. */
const COMPOSER_ROW_HEIGHT = 44;

/**
 * The side panel as a column beside its chat: the phone bot chat's panel layer, whose views run
 * under a row of tabs at the bottom, on the same line as the composer next to them. The keyboard
 * covers the row; the views end above it.
 */
export function SplitPanelLayer(props: {
  readonly threadKey: string;
  readonly children: ReactNode;
}) {
  const { threadKey } = props;
  const chat = useSplitPanelChat(threadKey);
  const ownInset = useComposerBottomInset();
  const { paddingVertical } = useComposerChrome();
  const composerRow = COMPOSER_ROW_HEIGHT + 2 * paddingVertical;
  const bottom =
    (chat?.bottomInset ?? ownInset) +
    COMPOSER_BOTTOM_GUTTER +
    (composerRow - BOT_CHAT_BAR_HEIGHT) / 2;
  const top = bottom + BOT_CHAT_BAR_HEIGHT;

  const none = useSharedValue(0);
  // The menu and the fade measure from a composer's top edge, padding included.
  const covered = useSharedValue(top + COMPOSER_CAPSULE_INSET);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the row's place to the styles that follow it on the UI thread
  useLayoutEffect(() => {
    covered.set(top + COMPOSER_CAPSULE_INSET);
  }, [covered, top]);

  const [leaveComposer] = useState(() => () => readSplitPanelChat(threadKey)?.leaveComposer());
  const panel = useMemo(
    () => ({
      threadKey,
      beside: true,
      composerHeight: covered,
      cardsHeight: none,
      composerInset: top,
      shown: true,
      warm: true,
      leaveComposer,
    }),
    [threadKey, covered, none, top, leaveComposer],
  );
  const taps = useMemo(() => watchTaps(leaveComposer), [leaveComposer]);
  const { height: keyboard, progress } = useReanimatedKeyboardAnimation();
  // As much as the row takes slides under the keyboard, so a list's end lands on its top edge.
  const viewsStyle = useAnimatedStyle(() => ({
    paddingBottom: Math.max(0, -keyboard.value - progress.value * top),
  }));
  const noComposer = { composerHeight: none, cardsHeight: none, keyboardOffset: 0, columnWidth: 0 };
  return (
    <BotChatPanelContext value={panel}>
      <View className="flex-1 bg-sheet">
        <Animated.View className="flex-1" style={viewsStyle} {...taps}>
          <StillKeyboard>{props.children}</StillKeyboard>
        </Animated.View>
        <BotChatTabStrip
          beside
          threadKey={threadKey}
          bottom={bottom}
          menuBottom={covered}
          composer={chat?.composer ?? noComposer}
          onAddItem={chat?.onAddItem}
        />
      </View>
    </BotChatPanelContext>
  );
}
