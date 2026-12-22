import { useNavigation } from "@react-navigation/native";
import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";

import { keepSidePanelClosedOnReturn } from "../side-panel/useReopenSidePanelOnReturn";
import { useReturnToThread } from "../threads/thread-inspector-navigation";

/**
 * Leaves an artifact's page for the composer of the chat it was opened from, past any artifact in
 * between and without the panel that would cover the note just added there.
 */
export function useReturnToComposer() {
  const navigation = useNavigation();
  const returnToThread = useReturnToThread();
  return (chatKey: string) => {
    const chat = parseScopedThreadKey(chatKey);
    if (chat === null) return;
    const route = navigation.getState()?.routes.findLast(({ name }) => name === "Thread");
    const shown = route?.params as Partial<typeof chat> | undefined;
    if (route && `${shown?.environmentId}:${shown?.threadId}` === chatKey)
      keepSidePanelClosedOnReturn(route.key);
    returnToThread(chat);
  };
}
