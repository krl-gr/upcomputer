import { useEffect, useEffectEvent } from "react";
import { useWindowDimensions, View } from "react-native";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

import { AppText as Text } from "../../../components/ui/AppText";
import { UpIcon } from "../../../components/up-icons/UpIcon";
import { TaskProjectBadge } from "../../tasks/TaskProjectBadge";
import {
  leaveTaskDrag,
  registerTaskDropTarget,
  setTaskDragOver,
  taskDragListLeft,
  taskDragPoint,
  taskDragPresence,
  useTaskDrag,
} from "./botChatTaskDrag";
import type { DraggedItem } from "./draggedItem";
import { useBotChatRaisedStyle, useBotChatSurface } from "./botChatSurface";
import { DragOverlay } from "./DragOverlay";
import {
  composerTop,
  isOverComposer,
  type ComposerPlace,
  type DragPoint,
} from "./floatingControlLayout";
import type { BotChatComposerPlace } from "./useBotChatTabDrag";

/** The card floats this far over the finger, which would hide it. */
const FINGER_GAP = 18;
const SCREEN_EDGE = 12;
const CARD_MAX_WIDTH = 300;
const CARD_ICON = 24;

/**
 * The task or artifact a finger holds over a phone's bot chat, above the panel, the composer and the tab row:
 * the row or the tab as one raised card. The composer shows by itself that it takes it.
 */
export function BotChatTaskDragLayer(props: {
  readonly threadKey: string;
  /** Adds a dropped item to the message; absent while the composer takes no quotes. */
  readonly onAdd: ((item: DraggedItem) => void) | undefined;
  readonly composer: BotChatComposerPlace;
}) {
  const { threadKey, onAdd } = props;
  const { composerHeight, cardsHeight, keyboardOffset, columnWidth } = props.composer;
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();
  const { height: keyboard } = useReanimatedKeyboardAnimation();
  const drag = useTaskDrag(threadKey);
  const place = (): ComposerPlace => {
    "worklet";
    return {
      left: columnWidth === undefined ? 0 : taskDragListLeft.value - columnWidth,
      right: columnWidth === undefined ? screenWidth : taskDragListLeft.value,
      screenHeight,
      height: composerHeight.value,
      cardsHeight: cardsHeight.value,
      bottomInset: keyboardOffset,
      keyboardHeight: -keyboard.value,
    };
  };
  const contains = useEffectEvent((finger: DragPoint) => isOverComposer(finger, place()));
  const landing = useEffectEvent(() => {
    const at = place();
    return { x: (at.left + at.right) / 2, y: composerTop(at) + 60 };
  });
  const add = useEffectEvent((item: DraggedItem) => onAdd?.(item));
  const takesQuotes = onAdd !== undefined;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- offers this chat's composer to the drag, which starts in the panel
  useEffect(() => {
    if (!takesQuotes) return;
    return registerTaskDropTarget(threadKey, {
      contains: (finger) => contains(finger),
      landing: () => landing(),
      add: (item) => add(item),
    });
  }, [threadKey, takesQuotes]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a chat left during a drag takes the gesture with it, so nothing else would end the drag
  useEffect(() => () => leaveTaskDrag(threadKey), [threadKey]);
  const held = drag?.held === true;
  useAnimatedReaction(
    () =>
      held &&
      takesQuotes &&
      isOverComposer({ x: taskDragPoint.x.value, y: taskDragPoint.y.value }, place()),
    (over, was) => {
      if (over !== was) runOnJS(setTaskDragOver)(over);
    },
    [held, takesQuotes, screenWidth, screenHeight, keyboardOffset, columnWidth],
  );
  return (
    <DragOverlay over={columnWidth !== undefined} shown={drag !== null}>
      {drag ? <LiftedItem item={drag.item} /> : null}
    </DragOverlay>
  );
}

function LiftedItem(props: { readonly item: DraggedItem }) {
  const { item } = props;
  const raised = useBotChatRaisedStyle();
  const surface = useBotChatSurface();
  const { width: screenWidth } = useWindowDimensions();
  const size = useSharedValue({ width: 0, height: 0 });
  const style = useAnimatedStyle(() => {
    const { width, height } = size.value;
    const left = taskDragPoint.x.value - width / 2;
    const held = taskDragPresence.value;
    return {
      opacity: width === 0 ? 0 : held,
      transform: [
        {
          translateX: Math.max(SCREEN_EDGE, Math.min(screenWidth - SCREEN_EDGE - width, left)),
        },
        { translateY: taskDragPoint.y.value - height - FINGER_GAP },
        { scale: 0.86 + 0.14 * held },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="absolute top-0 left-0"
      style={style}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        size.set({ width, height });
      }}
    >
      <View style={[raised, CARD, { boxShadow: surface.lifted }]}>
        {!("taskId" in item) || item.project === undefined ? (
          <UpIcon
            name={"taskId" in item ? "square-check" : item.icon}
            size={22}
            tintColorClassName="accent-icon"
          />
        ) : (
          <TaskProjectBadge
            environmentId={item.environmentId as EnvironmentId}
            project={item.project}
            size={CARD_ICON}
          />
        )}
        <Text
          numberOfLines={1}
          className="min-w-0 shrink text-[17px] font-t3-medium text-foreground"
        >
          {item.title}
        </Text>
      </View>
    </Animated.View>
  );
}

const CARD = {
  flexDirection: "row",
  alignItems: "center",
  gap: 12,
  maxWidth: CARD_MAX_WIDTH,
  minHeight: 48,
  paddingHorizontal: 16,
  paddingVertical: 8,
  borderRadius: 24,
} as const;
