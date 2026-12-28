import { use, useEffect, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";

import { useScreenReaderEnabled } from "../../../lib/screenReader";
import { useHoldToDrag } from "../../../lib/useHoldToDrag";
import { BotChatPanelContext } from "./botChatPanelContext";
import {
  endTaskDrag,
  leaveTaskDrag,
  liftTask,
  taskDragListLeft,
  taskDragPoint,
  TaskRowGrabContext,
} from "./botChatTaskDrag";
import type { DraggedItem } from "./draggedItem";

/** A list that scrolled this recently is still moving: the finger came down to stop it. */
const SCROLLING_MS = 100;

type ListOf = (scrollEnabled: boolean, onScroll?: () => void) => ReactNode;

/**
 * In a phone bot chat's panel, the Tasks or Artifacts list whose rows can be dragged to the composer: hold a
 * row, then move. With a screen reader on no row lifts: a finger drifting in its double-tap and
 * hold would otherwise close the row's menu.
 */
export function BotChatTaskListDrag(props: { readonly children: ListOf }) {
  const threadKey = use(BotChatPanelContext)?.threadKey;
  return threadKey === undefined ? (
    props.children(true)
  ) : (
    <DragArea threadKey={threadKey}>{props.children}</DragArea>
  );
}

function DragArea(props: { readonly threadKey: string; readonly children: ListOf }) {
  const { threadKey } = props;
  const screenReader = useScreenReaderEnabled();
  const touched = useRef<DraggedItem | null>(null);
  const [holding, setHolding] = useState(false);
  const scrolledAt = useRef(0);
  const { gesture, hold } = useHoldToDrag({
    point: taskDragPoint,
    listLeft: taskDragListLeft,
    onHoldChange: setHolding,
    onLift: (x, y) => {
      if (touched.current) liftTask(threadKey, touched.current, x, y);
    },
    onEnd: endTaskDrag,
  });
  const [onScroll] = useState(() => () => {
    scrolledAt.current = Date.now();
  });
  const [grab] = useState(() => (item: DraggedItem) => {
    if (Date.now() - scrolledAt.current < SCROLLING_MS) return;
    touched.current = item;
    hold();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- another tab opened during a drag takes the list and its gesture away, so nothing else would end the drag
  useEffect(() => () => leaveTaskDrag(threadKey), [threadKey]);
  return (
    <TaskRowGrabContext value={screenReader ? null : grab}>
      <GestureDetector gesture={gesture}>
        <View collapsable={false} className="flex-1">
          {props.children(!holding, onScroll)}
        </View>
      </GestureDetector>
    </TaskRowGrabContext>
  );
}
