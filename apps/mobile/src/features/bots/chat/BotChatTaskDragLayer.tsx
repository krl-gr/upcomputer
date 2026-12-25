import { useEffect, useEffectEvent } from "react";
import { useWindowDimensions, View } from "react-native";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import type { AssistantCitation } from "@t3tools/contracts/assistantCitations";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { taskTitleCitation } from "@t3tools/shared/taskTitleCitation";

import { AppText as Text } from "../../../components/ui/AppText";
import { UpIcon } from "../../../components/up-icons/UpIcon";
import { TaskProjectBadge } from "../../tasks/TaskProjectBadge";
import {
  leaveTaskDrag,
  registerTaskDropTarget,
  setTaskDragOver,
  taskDragPoint,
  taskDragPresence,
  useTaskDrag,
  type DraggedTask,
} from "./botChatTaskDrag";
import { useBotChatRaisedStyle, useBotChatSurface } from "./botChatSurface";
import { composerTop, isOverComposer, type ComposerPlace } from "./floatingControlLayout";

/** The card floats this far over the finger, which would hide it. */
const FINGER_GAP = 18;
const SCREEN_EDGE = 12;
const CARD_MAX_WIDTH = 300;
const CARD_ICON = 24;

/**
 * The task a finger holds over a phone's bot chat, above the panel, the composer and the tab row:
 * the row or the tab as one raised card. The composer shows by itself that it takes the task.
 */
export function BotChatTaskDragLayer(props: {
  readonly threadKey: string;
  /** Quotes a dropped task in the message; absent while the composer takes no quotes. */
  readonly onQuote: ((citation: AssistantCitation) => void) | undefined;
  /** The composer's height above the screen's bottom edge, with the cards above it. */
  readonly composerHeight: SharedValue<number>;
  readonly cardsHeight: SharedValue<number>;
  /** How much of that height slides under the keyboard. */
  readonly keyboardOffset: number;
}) {
  const { threadKey, onQuote, composerHeight, cardsHeight, keyboardOffset } = props;
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();
  const { height: keyboard } = useReanimatedKeyboardAnimation();
  const drag = useTaskDrag(threadKey);
  const place = (): ComposerPlace => {
    "worklet";
    return {
      screenHeight,
      height: composerHeight.value,
      cardsHeight: cardsHeight.value,
      bottomInset: keyboardOffset,
      keyboardHeight: -keyboard.value,
    };
  };
  const contains = useEffectEvent((y: number) => isOverComposer(y, place()));
  const landing = useEffectEvent(() => ({ x: screenWidth / 2, y: composerTop(place()) + 60 }));
  const add = useEffectEvent((task: DraggedTask) => {
    const citation = taskTitleCitation(task);
    if (citation) onQuote?.(citation);
  });
  const takesQuotes = onQuote !== undefined;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- offers this chat's composer to the drag, which starts in the panel
  useEffect(() => {
    if (!takesQuotes) return;
    return registerTaskDropTarget(threadKey, {
      contains: (y) => contains(y),
      landing: () => landing(),
      add: (task) => add(task),
    });
  }, [threadKey, takesQuotes]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a chat left during a drag takes the gesture with it, so nothing else would end the drag
  useEffect(() => () => leaveTaskDrag(threadKey), [threadKey]);
  const held = drag?.held === true;
  useAnimatedReaction(
    () => held && takesQuotes && isOverComposer(taskDragPoint.y.value, place()),
    (over, was) => {
      if (over !== was) runOnJS(setTaskDragOver)(over);
    },
    [held, takesQuotes, screenHeight, keyboardOffset],
  );
  return drag ? <LiftedTask task={drag.task} /> : null;
}

function LiftedTask(props: { readonly task: DraggedTask }) {
  const { task } = props;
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
        {task.project === undefined ? (
          <UpIcon name="square-check" size={22} tintColorClassName="accent-icon" />
        ) : (
          <TaskProjectBadge
            environmentId={task.environmentId as EnvironmentId}
            project={task.project}
            size={CARD_ICON}
          />
        )}
        <Text
          numberOfLines={1}
          className="min-w-0 shrink text-[17px] font-t3-medium text-foreground"
        >
          {task.title}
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
