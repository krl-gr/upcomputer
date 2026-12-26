import { useSyncExternalStore } from "react";

import { forgetSavedTabs, readSavedTabs } from "./savedSidePanelTabs";
import { createSidePanels, type SidePanelState } from "./sidePanelState";

const panels = createSidePanels(readSavedTabs);

export const readSidePanel = panels.read;
export const updateSidePanel = panels.update;

/** The saved tabs go first: a chat still on screen reads them again. */
export function forgetSidePanels(environmentId: string) {
  forgetSavedTabs(environmentId);
  panels.forget(environmentId);
}

export function useSidePanel(threadKey: string): SidePanelState {
  const read = () => panels.read(threadKey);
  return useSyncExternalStore(panels.subscribe, read, read);
}
