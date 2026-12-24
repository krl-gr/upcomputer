import { useNavigation, useRoute } from "@react-navigation/native";
import { useEffect, useEffectEvent, useRef } from "react";
import { Platform } from "react-native";

import {
  NATIVE_DISMISSAL_ECHO_WINDOW_MS,
  type NavigationWithFinishTransitioning,
} from "../threads/use-thread-settings-sheet-presentation";

type NavigationWithTransitionEnd = {
  readonly addListener: (
    type: "transitionEnd",
    callback: (event: { readonly data: { readonly closing: boolean } }) => void,
  ) => () => void;
};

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
  // A sheet opened from the panel, such as Tasks' Filters, still covers the chat when its close
  // button focuses the chat: iOS would dismiss a panel presented then along with it. Once a sheet
  // has moved, the panel waits until the sheet is gone or the page over the chat is.
  const settledAt = useRef<number | null>(null);
  const awaitsSettling = useRef(false);
  const reopen = useEffectEvent(() => {
    if (!composerReturns.delete(key)) openSidePanel();
  });
  const onFocus = useEffectEvent(() => {
    if (!reopenOnFocus.current) return;
    reopenOnFocus.current = false;
    // A swipe back settles before the router's focus event.
    const at = settledAt.current;
    if (at !== null && Date.now() - at > NATIVE_DISMISSAL_ECHO_WINDOW_MS)
      awaitsSettling.current = true;
    else reopen();
  });
  const onSettled = useEffectEvent(() => {
    settledAt.current = Date.now();
    if (!awaitsSettling.current) return;
    awaitsSettling.current = false;
    reopen();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens for the chat route regaining focus after a page the side panel opened over it
  useEffect(() => {
    const removers = [
      navigation.addListener("focus", () => onFocus()),
      navigation.addListener("blur", () => {
        awaitsSettling.current = false;
      }),
    ];
    // On iOS `finishTransitioning` reports sheets only; a page going back reports the chat's own
    // `transitionEnd`. Android reports every page and needs no waiting.
    if (Platform.OS === "ios")
      removers.push(
        (navigation as unknown as NavigationWithFinishTransitioning).addListener(
          "finishTransitioning",
          () => onSettled(),
        ),
        (navigation as unknown as NavigationWithTransitionEnd).addListener(
          "transitionEnd",
          ({ data }) => {
            if (!data.closing) onSettled();
          },
        ),
      );
    return () => {
      for (const remove of removers) remove();
    };
  }, [navigation, awaitsSettling]);
  return () => {
    reopenOnFocus.current = true;
    settledAt.current = null;
    // One left by a return that had no panel to reopen.
    composerReturns.delete(key);
  };
}
