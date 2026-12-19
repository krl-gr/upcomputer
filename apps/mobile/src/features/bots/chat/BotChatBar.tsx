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
  const swipeBack = useEffectEvent(() => goBack());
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
        className={
          Platform.OS === "android"
            ? // One close group in the middle, a gap apart as the composer above it.
              "absolute right-0 left-0 flex-row items-center justify-center gap-2"
            : "absolute right-0 left-0 flex-row items-center justify-center gap-4"
        }
        style={[
          {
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

const BUTTON_SHAPE = {
  width: 76,
  height: 40,
  borderRadius: 20,
  alignItems: "center",
  justifyContent: "center",
} as const;
// Android's current button is a wide, flat, soft pill under the icon, not a raised capsule.
const ANDROID_BUTTON_SHAPE = {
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
  if (Platform.OS === "android") return <AndroidBarButton {...props} />;
  const icon = (
    <UpIcon
      name={props.icon}
      size={24}
      tintColorClassName={props.selected ? "accent-icon" : "accent-icon-muted"}
    />
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.selected === true }}
      onPress={props.onPress}
      hitSlop={{ top: 6, bottom: 10, left: 6, right: 6 }}
      className="active:opacity-60"
    >
      {props.selected ? (
        <ChromeCapsule style={BUTTON_SHAPE} fallbackClassName="bg-subtle">
          {icon}
        </ChromeCapsule>
      ) : (
        <View style={BUTTON_SHAPE}>{icon}</View>
      )}
    </Pressable>
  );
}

/** The icon centered on its pill, which only the current button shows. */
function AndroidBarButton(props: {
  readonly icon: UpIconName;
  readonly label: string;
  readonly selected?: boolean;
  readonly onPress: () => void;
}) {
  const surface = useBotChatSurface();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.selected === true }}
      onPress={props.onPress}
      // Half the gap to the next button and to the composer, so no two targets overlap.
      hitSlop={{ top: 4, bottom: 8, left: 4, right: 4 }}
      className="active:opacity-60"
      style={[
        ANDROID_BUTTON_SHAPE,
        props.selected ? { backgroundColor: surface.screenWell } : undefined,
      ]}
    >
      <UpIcon
        name={props.icon}
        size={26}
        tintColorClassName={props.selected ? "accent-icon" : "accent-icon-muted"}
      />
    </Pressable>
  );
}
