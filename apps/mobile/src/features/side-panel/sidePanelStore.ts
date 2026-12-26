import { useSyncExternalStore } from "react";

import { readSavedTabs } from "./savedSidePanelTabs";
import { createSidePanels, type SidePanelState } from "./sidePanelState";

const panels = createSidePanels(readSavedTabs);

export const readSidePanel = panels.read;
export const updateSidePanel = panels.update;

export function useSidePanel(threadKey: string): SidePanelState {
  const read = () => panels.read(threadKey);
  return useSyncExternalStore(panels.subscribe, read, read);
}
