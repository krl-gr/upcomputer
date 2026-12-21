import { useAtomValue } from "@effect/atom-react";
import { resolveSidebarRowLayout } from "@t3tools/client-runtime/thread-row-layout";
import { DEFAULT_THREAD_SWIPES } from "@t3tools/client-runtime/state/thread-list";
import { AsyncResult } from "effect/reactivity";
import { useMemo } from "react";

import { mobilePreferencesAtom } from "../../state/preferences";
import { PHONE_DEFAULT_STORED_LAYOUT } from "../home/sidebar/sidebarRowLayout";
import {
  usePhoneSidebarRowItemsOff,
  withoutSidebarRowItems,
} from "../home/sidebar/sidebarRowLayoutFeatures";

const EMPTY_LAYOUT = {};

/** The thread list card layout saved on this device, resolved against mobile's defaults. */
export function useThreadRowLayout() {
  const stored = useAtomValue(mobilePreferencesAtom, (preferences) =>
    AsyncResult.isSuccess(preferences)
      ? (preferences.value.threadRowLayout ?? EMPTY_LAYOUT)
      : EMPTY_LAYOUT,
  );
  const itemsOff = usePhoneSidebarRowItemsOff();
  return useMemo(
    () =>
      withoutSidebarRowItems(
        resolveSidebarRowLayout(stored, PHONE_DEFAULT_STORED_LAYOUT),
        itemsOff,
      ),
    [stored, itemsOff],
  );
}

export function useThreadSwipes() {
  return useAtomValue(mobilePreferencesAtom, (preferences) =>
    AsyncResult.isSuccess(preferences)
      ? (preferences.value.threadSwipes ?? DEFAULT_THREAD_SWIPES)
      : DEFAULT_THREAD_SWIPES,
  );
}
