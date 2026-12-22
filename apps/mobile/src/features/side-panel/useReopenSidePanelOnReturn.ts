import { useNavigation, useRoute } from "@react-navigation/native";
import { useEffect, useEffectEvent, useRef } from "react";

/** Chat routes, by key, whose next return is to their composer. */
const composerReturns = new Set<string>();

/** Keeps the panel closed when the chat route `routeKey` regains focus next. */
export function keepSidePanelClosedOnReturn(routeKey: string) {
  composerReturns.add(routeKey);
}

/**
 * A page opened from the side panel sheet closes the sheet first; when the chat route regains
 * focus, Back to the chat reopens the panel on the view it was showing. Returns the sheet's
 * `onLeaveSheet`.
 */
export function useReopenSidePanelOnReturn(openSidePanel: () => void) {
  const navigation = useNavigation();
  const { key } = useRoute();
  const reopenOnFocus = useRef(false);
  const reopen = useEffectEvent(() => {
    if (!reopenOnFocus.current) return;
    reopenOnFocus.current = false;
    if (!composerReturns.delete(key)) openSidePanel();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens for the chat route regaining focus after a page the side panel opened over it
  useEffect(() => navigation.addListener("focus", () => reopen()), [navigation]);
  return () => {
    reopenOnFocus.current = true;
    // One left by a return that had no panel to reopen.
    composerReturns.delete(key);
  };
}
