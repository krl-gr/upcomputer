import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useNavigation, usePreventRemove } from "@react-navigation/native";
import { useEffect, useLayoutEffect, type ReactNode } from "react";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";

import { InspectorCloseContext } from "../../layout/inspector-bar-store";
import {
  BotChatPanelContext,
  botChatKey,
  publishBotChatPanel,
  setBotChatPanelOpen,
  takeBotChatLeaving,
  useBotChatChrome,
  useBotChatPanelOpen,
  useBotChatPanelSource,
} from "./botChatChrome";

/**
 * Hands the chat route's side panel to the layer inside the chat screen. The route builds the
 * panel (it owns the thread's git and terminal state); the screen knows where the composer is.
 */
export function BotChatPanelSource(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly render: () => ReactNode;
}) {
  const threadKey = botChatKey(props.environmentId, props.threadId);
  const { render } = props;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes the route's side panel to the store the chat screen's layer reads
  useLayoutEffect(() => {
    publishBotChatPanel(threadKey, render);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a chat that is left opens on the chat again, not on its panel
  useEffect(
    () => () => {
      publishBotChatPanel(threadKey, null);
      setBotChatPanelOpen(threadKey, false);
    },
    [threadKey],
  );
  return null;
}

/**
 * A bot chat's side panel on the phone: a layer over the chat that takes the whole screen above
 * the composer (the chat's bar goes while it is open). Not a sheet, so the composer and the bar
 * under it stay on screen and the panel gets shorter while the keyboard is up.
 */
export function BotChatPanelLayer(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  /** The composer's height above the screen's bottom edge, keyboard closed. */
  readonly composerHeight: SharedValue<number>;
  /** How much of that height slides under the keyboard. */
  readonly keyboardOffset: number;
}) {
  const chrome = useBotChatChrome(props.environmentId, props.threadId);
  return chrome ? <Layer {...props} threadKey={chrome.threadKey} /> : null;
}

function Layer(props: {
  readonly threadKey: string;
  readonly composerHeight: SharedValue<number>;
  readonly keyboardOffset: number;
}) {
  const { threadKey, composerHeight, keyboardOffset } = props;
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const open = useBotChatPanelOpen(threadKey);
  const render = useBotChatPanelSource(threadKey);
  const close = () => setBotChatPanelOpen(threadKey, false);
  // System Back and the edge swipe close the panel; the bar's Back leaves for the list.
  usePreventRemove(open, ({ data }) => {
    const toList = takeBotChatLeaving(threadKey);
    close();
    if (toList) navigation.dispatch(data.action);
  });
  const { height: keyboard } = useReanimatedKeyboardAnimation();
  const contentStyle = useAnimatedStyle(() => ({
    paddingBottom: composerHeight.value + Math.max(0, -keyboard.value - keyboardOffset),
  }));
  if (!open || render === null) return null;
  return (
    <Animated.View
      entering={FadeIn.duration(140)}
      exiting={FadeOut.duration(120)}
      className="absolute inset-0 bg-sheet-solid"
      style={contentStyle}
    >
      <BotChatPanelContext value>
        <InspectorCloseContext value={close}>
          {/* The layer ends at the composer, which keeps the bottom safe area. */}
          <SafeAreaInsetsContext value={{ ...insets, bottom: 0 }}>{render()}</SafeAreaInsetsContext>
        </InspectorCloseContext>
      </BotChatPanelContext>
    </Animated.View>
  );
}
