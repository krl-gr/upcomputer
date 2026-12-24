import { useGT } from "gt-react-native";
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
import type { EnvironmentId } from "@t3tools/contracts";

import { AppText as Text } from "../../../components/ui/AppText";
import { UpIcon } from "../../../components/up-icons/UpIcon";
import {
  captureComposerDraftInsertion,
  insertComposerDraftText,
} from "../../../state/use-composer-drafts";
import { TaskProjectBadge } from "../../tasks/TaskProjectBadge";
import {
  endTaskDrag,
  registerTaskDropTarget,
  setTaskDragOver,
  taskDragPoint,
  taskDragPresence,
  taskQuote,
  useTaskDrag,
  type DraggedTask,
} from "./botChatTaskDrag";
import { useBotChatRaisedStyle, useBotChatSurface } from "./botChatSurface";

/** The card floats this far over the finger, which would hide it. */
const FINGER_GAP = 18;
/** The composer takes the task a little before the finger reaches it. */
const DROP_SLOP = 12;
const SCREEN_EDGE = 12;
const CARD_MAX_WIDTH = 300;
const CARD_ICON = 24;

/**
 * The task a finger holds over a phone's bot chat, above the panel, the composer and the tab row:
 * the row or the tab as one raised card. The composer shows by itself that it takes the task.
 */
export function BotChatTaskDragLayer(props: {
  readonly threadKey: string;
  /** The draft a dropped task is quoted in, as the composer edits it. */
  readonly draftKey: string;
  readonly composerHeight: SharedValue<number>;
  /** How much of that height slides under the keyboard. */
  readonly keyboardOffset: number;
}) {
  const { threadKey, draftKey, composerHeight, keyboardOffset } = props;
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();
  const { height: keyboard } = useReanimatedKeyboardAnimation();
  const drag = useTaskDrag(threadKey);
  const composerTop = () =>
    screenHeight - composerHeight.value - Math.max(0, -keyboard.value - keyboardOffset);
  const contains = useEffectEvent((y: number) => y > composerTop() - DROP_SLOP);
  const landing = useEffectEvent(() => ({ x: screenWidth / 2, y: composerTop() + 60 }));
  const add = useEffectEvent((task: DraggedTask) => {
    const quote = taskQuote(task);
    if (quote === null) return;
    const target = captureComposerDraftInsertion(draftKey);
    const spaced = target.start > 0 && !/\s/.test(target.text[target.start - 1]!);
    insertComposerDraftText(draftKey, spaced ? ` ${quote}` : quote, target);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- offers this chat's composer to the drag, which starts in the panel
  useEffect(() => {
    const unregister = registerTaskDropTarget(threadKey, {
      contains: (y) => contains(y),
      landing: () => landing(),
      add: (task) => add(task),
    });
    return () => {
      unregister();
      endTaskDrag(null);
    };
  }, [threadKey]);
  const held = drag?.held === true;
  useAnimatedReaction(
    () =>
      held &&
      taskDragPoint.y.value >
        screenHeight -
          composerHeight.value -
          Math.max(0, -keyboard.value - keyboardOffset) -
          DROP_SLOP,
    (over, was) => {
      if (over !== was) runOnJS(setTaskDragOver)(over);
    },
    [held, screenHeight, keyboardOffset],
  );
  return drag ? <LiftedTask task={drag.task} over={drag.over} /> : null;
}

function LiftedTask(props: { readonly task: DraggedTask; readonly over: boolean }) {
  const { task, over } = props;
  const gt = useGT();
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
        <View className="min-w-0 shrink">
          <Text numberOfLines={1} className="text-[17px] font-t3-medium text-foreground">
            {task.title}
          </Text>
          {over ? (
            <Text numberOfLines={1} className="text-sm text-primary-text">
              {gt`Let go to add to your message`}
            </Text>
          ) : null}
        </View>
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
