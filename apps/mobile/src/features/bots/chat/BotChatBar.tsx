import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useEffectEvent, useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, { interpolate, runOnJS, useAnimatedStyle } from "react-native-reanimated";

import { useComposerBottomInset } from "../../../components/ComposerSurface";
import { UpIcon, type UpIconName } from "../../../components/up-icons/UpIcon";
import { useWorkspaceBackNavigation } from "../../layout/workspace/useAndroidWorkspaceNavigation";
import {
  BOT_CHAT_BAR_HEIGHT,
  BOT_CHAT_BAR_DROP,
  BOT_CHAT_GAP,
  markBotChatLeaving,
  setBotChatPanelOpen,
  useBotChatChrome,
  useBotChatPanelOpen,
} from "./botChatChrome";
import { useBotChatSurface } from "./botChatSurface";
import { ChromeCapsule } from "./ChromeCapsule";

/**
 * A bot chat's three buttons under the composer on the phone: Back to the list, the chat and the
 * side panel, with the one on screen highlighted. Fixed to the bottom edge, so the keyboard
 * covers it while the composer rides above.
 */
export function BotChatBar(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  const chrome = useBotChatChrome(props.environmentId, props.threadId);
  return chrome ? <Bar threadKey={chrome.threadKey} /> : null;
}

function Bar(props: { readonly threadKey: string }) {
  const gt = useGT();
  const bottomInset = useComposerBottomInset();
  const goBack = useWorkspaceBackNavigation();
  const panelOpen = useBotChatPanelOpen(props.threadKey);
  // With no Back button in the top bar, UIKit turns its own swipe back off. This one keeps the
  // swipe's meaning: it closes the open panel, and from the chat it goes to the list.
  const swipeBack = useEffectEvent(() =>
    panelOpen ? setBotChatPanelOpen(props.threadKey, false) : goBack(),
  );
  const [edgeSwipe] = useState(() =>
    Gesture.Pan()
      .activeOffsetX(12)
      .failOffsetY([-16, 16])
      .onEnd((event) => {
        if (event.translationX > 48 || event.velocityX > 600) runOnJS(swipeBack)();
      }),
  );
  const { progress: keyboardProgress } = useReanimatedKeyboardAnimation();
  // Hide under the translucent iOS keyboard so the icons do not show through its bottom row.
  const barVisibilityStyle = useAnimatedStyle(() => ({
    opacity: interpolate(keyboardProgress.value, [0, 0.35], [1, 0], "clamp"),
  }));
  return (
    <>
      {/* Android's own back gesture and button do the same: close the panel, then the list. */}
      {Platform.OS === "ios" ? (
        <GestureDetector gesture={edgeSwipe}>
          <View className="absolute top-0 bottom-0 left-0" style={{ width: EDGE_SWIPE_WIDTH }} />
        </GestureDetector>
      ) : null}
      <Animated.View
        pointerEvents="box-none"
        // One close group in the middle, a gap apart as the composer above it.
        className="absolute right-0 left-0 flex-row items-center justify-center"
        style={[
          {
            gap: BOT_CHAT_GAP,
            bottom: Math.max(bottomInset - BOT_CHAT_BAR_DROP, 8),
            height: BOT_CHAT_BAR_HEIGHT,
          },
          barVisibilityStyle,
        ]}
      >
        <BarButton
          icon="menu"
          label={gt`Back to the list`}
          onPress={() => {
            // The open panel guards the route's removal; this tells it to let Back through.
            if (panelOpen) markBotChatLeaving(props.threadKey);
            goBack();
          }}
        />
        <BarButton
          icon="message"
          label={gt`Chat`}
          selected={!panelOpen}
          onPress={() => setBotChatPanelOpen(props.threadKey, false)}
        />
        <BarButton
          icon="layers"
          label={gt`Side panel`}
          selected={panelOpen}
          onPress={() => setBotChatPanelOpen(props.threadKey, true)}
        />
      </Animated.View>
    </>
  );
}

const EDGE_SWIPE_WIDTH = 16;

// The current button is a wide pill under the icon: glass on iOS, a flat soft well on Android.
const BUTTON_SHAPE = {
  width: 84,
  height: BOT_CHAT_BAR_HEIGHT,
  borderRadius: BOT_CHAT_BAR_HEIGHT / 2,
  alignItems: "center",
  justifyContent: "center",
} as const;

function BarButton(props: {
  readonly icon: UpIconName;
  readonly label: string;
  readonly selected?: boolean;
  readonly onPress: () => void;
}) {
  const surface = useBotChatSurface();
  const icon = (
    <UpIcon
      name={props.icon}
      size={26}
      tintColorClassName={props.selected ? "accent-icon" : "accent-icon-muted"}
    />
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.selected === true }}
      onPress={props.onPress}
      // Half the gap to the next button and to the composer, so no two targets overlap.
      hitSlop={{ top: 4, bottom: 8, left: 4, right: 4 }}
      className="active:opacity-60"
    >
      {props.selected && Platform.OS === "ios" ? (
        <ChromeCapsule style={BUTTON_SHAPE} fallbackClassName="bg-subtle">
          {icon}
        </ChromeCapsule>
      ) : (
        <View
          // A fresh view when the well comes or goes: Android drops the corner radius of a
          // background that changes after mount, and the pill turns into a square.
          key={props.selected ? "well" : "plain"}
          style={[
            BUTTON_SHAPE,
            props.selected ? { backgroundColor: surface.screenWell } : undefined,
          ]}
        >
          {icon}
        </View>
      )}
    </Pressable>
  );
}
