import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useNavigation, usePreventRemove } from "@react-navigation/native";
import { useEffect, useLayoutEffect, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, {
  Easing,
  SlideInDown,
  SlideOutDown,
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
 * A bot chat's side panel on the phone: a layer over the chat, from under the bot's pill down to
 * the composer. Not a sheet, so the composer and the bar under it stay on screen and the panel
 * gets shorter while the keyboard is up.
 */
export function BotChatPanelLayer(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  /** The bar's height: the layer starts under it. */
  readonly top: number;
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
  readonly top: number;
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
      entering={SlideInDown.duration(260).easing(Easing.out(Easing.cubic))}
      exiting={SlideOutDown.duration(200).easing(Easing.in(Easing.cubic))}
      className="absolute border-border bg-sheet-solid"
      style={[
        // The hairline shows the panel's edge in the dark theme; only its top is on screen.
        { top: props.top + 6, bottom: -1, left: -1, right: -1 },
        {
          borderWidth: StyleSheet.hairlineWidth,
          borderTopLeftRadius: 26,
          borderTopRightRadius: 26,
        },
        {
          borderCurve: "continuous",
          shadowColor: "#000",
          shadowOpacity: 0.12,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: -2 },
        },
      ]}
    >
      <Animated.View
        className="flex-1 overflow-hidden"
        style={[
          { borderTopLeftRadius: 26, borderTopRightRadius: 26, borderCurve: "continuous" },
          contentStyle,
        ]}
      >
        <View className="flex-1">
          <BotChatPanelContext value>
            <InspectorCloseContext value={close}>
              {/* The layer starts under the bar and ends at the composer. */}
              <SafeAreaInsetsContext value={{ ...insets, top: 4, bottom: 0 }}>
                {render()}
              </SafeAreaInsetsContext>
            </InspectorCloseContext>
          </BotChatPanelContext>
        </View>
      </Animated.View>
    </Animated.View>
  );
}
