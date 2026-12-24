import { useNavigation, useRoute } from "@react-navigation/native";
import { useEffect, useEffectEvent, useRef } from "react";
import { Platform } from "react-native";

import {
  NATIVE_DISMISSAL_ECHO_WINDOW_MS,
  type NavigationWithFinishTransitioning,
} from "../threads/use-thread-settings-sheet-presentation";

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
  // button focuses the chat: iOS would dismiss a panel presented then along with it.
  const sheetMovedAt = useRef<number | null>(null);
  const awaitsSheet = useRef(false);
  const reopen = useEffectEvent(() => {
    if (!composerReturns.delete(key)) openSidePanel();
  });
  const onFocus = useEffectEvent(() => {
    if (!reopenOnFocus.current) return;
    reopenOnFocus.current = false;
    const movedAt = sheetMovedAt.current;
    if (movedAt !== null && Date.now() - movedAt > NATIVE_DISMISSAL_ECHO_WINDOW_MS)
      awaitsSheet.current = true;
    else reopen();
  });
  const onSheetMoved = useEffectEvent(() => {
    sheetMovedAt.current = Date.now();
    if (!awaitsSheet.current) return;
    awaitsSheet.current = false;
    reopen();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens for the chat route regaining focus after a page the side panel opened over it
  useEffect(() => {
    const removers = [
      navigation.addListener("focus", () => onFocus()),
      navigation.addListener("blur", () => {
        awaitsSheet.current = false;
      }),
    ];
    // The stack reports only its sheets here on iOS, and every page on Android.
    if (Platform.OS === "ios")
      removers.push(
        (navigation as unknown as NavigationWithFinishTransitioning).addListener(
          "finishTransitioning",
          () => onSheetMoved(),
        ),
      );
    return () => {
      for (const remove of removers) remove();
    };
  }, [navigation, awaitsSheet]);
  return () => {
    reopenOnFocus.current = true;
    sheetMovedAt.current = null;
    // One left by a return that had no panel to reopen.
    composerReturns.delete(key);
  };
}
