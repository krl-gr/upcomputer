import type { NativeStackHeaderItem } from "@react-navigation/native-stack";
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";

import { NativeStackScreenOptions } from "../../native/StackHeader";
import { useDeviceType, useNativeLayoutMetrics } from "../../native/native-layout-metrics";

type RailItems = ReadonlyArray<NativeStackHeaderItem>;

const NONE: RailItems = [];
// The actions of the panel's view on screen, by chat.
const rails = new Map<string, RailItems>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function publishSidePanelRailItems(threadKey: string, items: RailItems) {
  const shown = rails.get(threadKey) ?? NONE;
  if (shown.length === 0 && items.length === 0) return;
  if (items.length === 0) rails.delete(threadKey);
  else rails.set(threadKey, items);
  for (const listener of listeners) listener();
}

/** Whether the panel's views have the unfolded iPhone's side bar to put their actions in. */
export function useSidePanelRail() {
  const metrics = useNativeLayoutMetrics();
  const unfolded = useDeviceType() === "duo-unfolded";
  return Platform.OS === "ios" && unfolded && (metrics?.verticalBarEdge ?? "none") !== "none";
}

/**
 * The actions of the side panel's view in the chat's bar, which owns the side bar: a panel's own
 * bar would lie along the panel's top. V5StackHeader reads the option.
 */
export function SidePanelRailItems(props: { readonly threadKey: string; readonly shown: boolean }) {
  const read = () => (props.shown ? (rails.get(props.threadKey) ?? NONE) : NONE);
  const items = useSyncExternalStore(subscribe, read, read);
  return (
    <NativeStackScreenOptions
      options={{ unstable_headerPanelItems: () => items }}
      optionsVersion={items}
    />
  );
}
