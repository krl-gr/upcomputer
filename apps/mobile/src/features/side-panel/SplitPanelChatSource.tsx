import { use, useLayoutEffect, useState } from "react";
import { View } from "react-native";

import { useComposerBottomInset } from "../../components/ComposerSurface";
import { BotChatPanelContext } from "../bots/chat/botChatPanelContext";
import { BotChatTaskDragLayer } from "../bots/chat/BotChatTaskDragLayer";
import type { DraggedItem } from "../bots/chat/draggedItem";
import type { BotChatComposerPlace } from "../bots/chat/useBotChatTabDrag";
import { useAdaptiveWorkspaceLayout } from "../layout/adaptive-workspace-context";
import { publishSplitPanelChat } from "./splitPanelChat";

/**
 * In split view, a chat's side of the panel next to it: tells the panel where its composer is, so
 * the panel's tabs share its line, and takes the tasks and artifacts dragged to it.
 */
export function SplitPanelChatSource(props: {
  readonly threadKey: string;
  readonly composer: BotChatComposerPlace;
  readonly onAddItem: ((item: DraggedItem) => void) | undefined;
  readonly leaveComposer: () => void;
}) {
  const { layout } = useAdaptiveWorkspaceLayout();
  // A side chat inside the panel has no panel of its own.
  const inPanel = use(BotChatPanelContext) !== null;
  return layout.usesSplitView && !inPanel ? <Source {...props} /> : null;
}

function Source(props: Parameters<typeof SplitPanelChatSource>[0]) {
  const { threadKey, onAddItem, leaveComposer } = props;
  const { composerHeight, cardsHeight, keyboardOffset } = props.composer;
  const bottomInset = useComposerBottomInset();
  const [columnWidth, setColumnWidth] = useState(0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the composer to the side panel, which another native column draws
  useLayoutEffect(
    () =>
      publishSplitPanelChat(threadKey, {
        composer: { composerHeight, cardsHeight, keyboardOffset, columnWidth },
        bottomInset,
        onAddItem,
        leaveComposer,
      }),
    [
      threadKey,
      composerHeight,
      cardsHeight,
      keyboardOffset,
      columnWidth,
      bottomInset,
      onAddItem,
      leaveComposer,
    ],
  );
  return (
    <>
      <View
        pointerEvents="none"
        className="absolute inset-0"
        onLayout={(event) => setColumnWidth(event.nativeEvent.layout.width)}
      />
      <BotChatTaskDragLayer
        threadKey={threadKey}
        onAdd={onAddItem}
        composer={{ composerHeight, cardsHeight, keyboardOffset, columnWidth }}
      />
    </>
  );
}
