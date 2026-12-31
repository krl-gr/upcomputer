import * as Haptics from "expo-haptics";
import { useEffectEvent, useState } from "react";
import { Platform, View } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { UpIcon } from "../../../components/up-icons/UpIcon";
import { BOT_CHAT_CONTROL_HEIGHT } from "./botChatChrome";
import { ROW_EDGE } from "./botChatTabDrag";
import { useBotChatRaisedStyle } from "./botChatSurface";
import type { BotChatTabDrag } from "./useBotChatTabDrag";
import { countPullHint, stopPullHints } from "./pullBackHint";

/** How far the finger goes past the row's start before letting go means Back. */
const PULL_DISTANCE = 96;
/** Pulled back this far under it, the pull is off again, so a still finger never flickers. */
const PULL_HOLD = 10;
/** A finger that gets there sooner than this flicks the row. It has to rest there to count. */
const FLICK_MS = 180;
const FLICK_REST = 180;
/**
 * The finger's first move, which is a pull only when it goes to the right. As short as a scroll's,
 * so a slow start is a pull before the tab under it counts a long press.
 */
const PULL_SLOP = 8;
/** After this long a chat that is somehow still there gets its row back. */
const LEAVE_MS = 1500;
const SIZE = BOT_CHAT_CONTROL_HEIGHT;
/** The room at the row's start that Back takes: itself and a gap before the first tab. */
const ROOM = SIZE + 12;
/** How much further the row gives once letting go means Back. */
const ROOM_GIVE = 18;
/** How far the row moves by itself to show that Back is there. */
const HINT_ROOM = SIZE;

const SETTLE = { damping: 26, stiffness: 260, mass: 1 } as const;

function roomFor(distance: number) {
  "worklet";
  if (distance <= PULL_DISTANCE) return (Math.max(0, distance) / PULL_DISTANCE) * ROOM;
  return ROOM + ROOM_GIVE * (1 - 1 / (1 + (distance - PULL_DISTANCE) / PULL_DISTANCE));
}

/**
 * Pulling the row of tabs past its start, which leaves the chat as Back at the top left does. Only a
 * touch that lands while the row is at its start pulls: a flick that carries the row there ends
 * there. The tabs' own long press wins over it, so a tab being moved never leaves the chat.
 */
export function useBotChatPullBack(input: {
  readonly drag: Pick<BotChatTabDrag, "scroll" | "current" | "held" | "pulling">;
  readonly enabled: boolean;
  readonly onPull: () => void;
  readonly onBack: () => void;
}) {
  const { enabled } = input;
  const { scroll, current, held, pulling } = input.drag;
  /** The room open at the row's start. */
  const room = useSharedValue(0);
  /** Up to 1 as Back fills. Half filled, letting go leaves: what shows is what happens. */
  const armed = useSharedValue(0);
  const past = useSharedValue(false);
  const start = useSharedValue({ x: 0, y: 0, at: 0 });
  const onPull = useEffectEvent(() => input.onPull());
  const onReady = useEffectEvent(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  });
  const onBack = useEffectEvent(() => {
    stopPullHints();
    input.onBack();
  });
  const onHint = useEffectEvent(() => {
    if (!countPullHint()) return;
    const peek = withTiming(HINT_ROOM, { duration: 260 });
    // After the list's own bounce at its start.
    room.set(withDelay(320, withSequence(peek, withDelay(420, withTiming(0, { duration: 260 })))));
  });
  useAnimatedReaction(
    () => scroll.value <= 1,
    (atStart, was) => {
      if (enabled && atStart && was === false && current.value === null) runOnJS(onHint)();
    },
  );
  useAnimatedReaction(
    () => pulling.value && armed.value >= 0.5,
    (ready, was) => {
      if (ready && was === false) runOnJS(onReady)();
    },
  );
  const [gesture] = useState(() => {
    const pull = Gesture.Pan()
      .enabled(enabled)
      .manualActivation(true)
      .maxPointers(1)
      .shouldCancelWhenOutside(false)
      .onTouchesDown((event, manager) => {
        const touch = event.allTouches[0];
        if (event.numberOfTouches > 1 || !touch) return;
        if (scroll.value > 1 || current.value !== null) return manager.fail();
        start.value = { x: touch.absoluteX, y: touch.absoluteY, at: Date.now() };
      })
      .onTouchesMove((event, manager) => {
        const touch = event.allTouches[0];
        if (!touch || pulling.value) return;
        const x = touch.absoluteX - start.value.x;
        const y = Math.abs(touch.absoluteY - start.value.y);
        if (x < -4 || y > 12 || held.value !== null) return manager.fail();
        if (x < PULL_SLOP) return;
        pulling.value = true;
        manager.activate();
        runOnJS(onPull)();
      })
      .onUpdate((event) => {
        if (!pulling.value) return;
        const distance = event.absoluteX - start.value.x - PULL_SLOP;
        room.value = roomFor(distance);
        const on = distance >= PULL_DISTANCE - (past.value ? PULL_HOLD : 0);
        if (on === past.value) return;
        past.value = on;
        const rest = Date.now() - start.value.at < FLICK_MS ? FLICK_REST : 0;
        armed.value = on
          ? withDelay(rest, withTiming(1, { duration: 110 }))
          : withTiming(0, { duration: 110 });
      })
      .onFinalize((_, success) => {
        if (!pulling.value) return;
        pulling.value = false;
        const leaves = success && past.value && armed.value >= 0.5;
        past.value = false;
        if (leaves) runOnJS(onBack)();
        // Leaving, Back stays filled until the list covers the chat, however slow the phone.
        const rest = leaves ? LEAVE_MS : 0;
        armed.value = withDelay(rest, withTiming(0, { duration: 110 }));
        room.value = withDelay(rest, withSpring(0, SETTLE));
      });
    // Android's list takes the touch later than the pull does, and takes it from the tabs too. Known
    // to the gestures, it would leave a tab its tap at the end of a flick.
    if (Platform.OS === "android") return pull;
    const list = Gesture.Native();
    return Gesture.Simultaneous(pull.blocksExternalGesture(list), list);
  });
  const rowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: room.value }] }));
  return { gesture, rowStyle, room, armed };
}

/**
 * Back coming in from the screen's edge as the row is pulled: a disc grows in it, and once it fills
 * the button and the arrow turns to the screen's colour, letting go leaves the chat.
 */
export function BotChatPullBackMark(props: {
  readonly room: SharedValue<number>;
  readonly armed: SharedValue<number>;
}) {
  const { room, armed } = props;
  const raised = useBotChatRaisedStyle();
  const place = useAnimatedStyle(() => ({
    opacity: interpolate(room.value, [0, ROOM * 0.35], [0, 1], "clamp"),
    transform: [
      { translateX: Math.min(room.value, ROOM) - ROOM },
      { scale: 1 + 0.08 * armed.value },
    ],
  }));
  const disc = useAnimatedStyle(() => {
    const pulled = interpolate(room.value, [ROOM * 0.3, ROOM], [0, 0.86], "clamp");
    return {
      opacity: interpolate(armed.value, [0, 1], [0.14, 1]),
      transform: [{ scale: pulled + (1 - pulled) * armed.value }],
    };
  });
  const quiet = useAnimatedStyle(() => ({ opacity: 1 - armed.value }));
  const loud = useAnimatedStyle(() => ({ opacity: armed.value }));
  const icon = Platform.OS === "android" ? "arrow-left" : "chevron-left";
  const iconSize = Platform.OS === "android" ? 22 : 20;
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="absolute"
      style={[{ left: ROW_EDGE, width: SIZE, height: SIZE }, place]}
    >
      <View className="absolute inset-0" style={[raised, { borderRadius: SIZE / 2 }]} />
      <Animated.View
        className="absolute inset-0 bg-foreground"
        style={[{ borderRadius: SIZE / 2 }, disc]}
      />
      <Animated.View className="absolute inset-0 items-center justify-center" style={quiet}>
        <UpIcon name={icon} size={iconSize} tintColorClassName="accent-icon" />
      </Animated.View>
      <Animated.View className="absolute inset-0 items-center justify-center" style={loud}>
        <UpIcon name={icon} size={iconSize} tintColorClassName="accent-screen" />
      </Animated.View>
    </Animated.View>
  );
}
