import { useAtomValue } from "@effect/atom-react";
import type { SidebarRowItemId } from "@t3tools/client-runtime/thread-row-layout";
import { AsyncResult } from "effect/reactivity";

import { useServerConfigs } from "../../../state/entities";
import { mobilePreferencesAtom } from "../../../state/preferences";
import { resolveHiddenNavigationTabs } from "../../layout/workspace/navigation-tab-order";
import {
  phoneSidebarRowItemsOff,
  withSidebarRowItemsRestored,
  withoutSidebarRowItems,
} from "./sidebarRowLayout";

export { phoneSidebarRowItemsOff, withSidebarRowItemsRestored, withoutSidebarRowItems };

const EMPTY_HIDDEN_TABS: ReadonlyArray<string> = [];

export function usePhoneSidebarRowItemsOff(): ReadonlySet<SidebarRowItemId> {
  const hiddenNavigationTabs = useAtomValue(mobilePreferencesAtom, (preferences) =>
    AsyncResult.isSuccess(preferences)
      ? resolveHiddenNavigationTabs(preferences.value.hiddenNavigationTabs)
      : EMPTY_HIDDEN_TABS,
  );
  const serverConfigs = useServerConfigs();
  return phoneSidebarRowItemsOff({
    hiddenNavigationTabs,
    serverConfigs: serverConfigs.values(),
  });
}
