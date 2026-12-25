import { useAtomValue } from "@effect/atom-react";
import type {
  SidebarRowItemId,
  SidebarRowLayout,
  StoredSidebarRowLayout,
} from "@t3tools/client-runtime/thread-row-layout";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useMemo } from "react";

import { useServerConfigs } from "../../../state/entities";
import { mobilePreferencesAtom } from "../../../state/preferences";
import { resolveHiddenNavigationTabs } from "../../layout/workspace/navigation-tab-order";
import { useSubagentsShown } from "../../threads/subagentsShown";
import {
  isDefaultPhoneRowLayout,
  phoneRowLayout,
  phoneSidebarRowItemsOff,
  storedPhoneRowLayoutAfterEdit,
} from "./sidebarRowLayout";

const EMPTY_HIDDEN_TABS: ReadonlyArray<string> = [];

function usePhoneSidebarRowItemsOff(): ReadonlySet<SidebarRowItemId> {
  const hiddenNavigationTabs = useAtomValue(mobilePreferencesAtom, (preferences) =>
    AsyncResult.isSuccess(preferences)
      ? resolveHiddenNavigationTabs(preferences.value.hiddenNavigationTabs)
      : EMPTY_HIDDEN_TABS,
  );
  const serverConfigs = useServerConfigs();
  const subagentsShown = useSubagentsShown();
  return phoneSidebarRowItemsOff({
    hiddenNavigationTabs,
    serverConfigs: serverConfigs.values(),
    subagentsShown,
  });
}

/** The saved card layout as our phone cards show it: phone defaults, off features left out. */
export function usePhoneRowLayout(stored: StoredSidebarRowLayout): SidebarRowLayout {
  const itemsOff = usePhoneSidebarRowItemsOff();
  return useMemo(() => phoneRowLayout(stored, itemsOff), [stored, itemsOff]);
}

/**
 * What Settings › Thread rows edits: the visible layout, whether the saved one is the default,
 * and how an edit of the visible layout saves (off items go back where they were).
 */
export function usePhoneRowLayoutEditor(stored: StoredSidebarRowLayout) {
  const itemsOff = usePhoneSidebarRowItemsOff();
  return {
    layout: phoneRowLayout(stored, itemsOff),
    isDefault: isDefaultPhoneRowLayout(stored),
    toStored: (
      change: (current: SidebarRowLayout) => SidebarRowLayout,
      current: StoredSidebarRowLayout | undefined,
    ) => storedPhoneRowLayoutAfterEdit(change, current ?? {}, itemsOff),
  };
}
