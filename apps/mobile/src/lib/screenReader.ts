import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";

let enabled = false;
let observing = false;
const listeners = new Set<() => void>();

function setEnabled(next: boolean) {
  if (next === enabled) return;
  enabled = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // The native listener outlives its subscribers, so the value stays current between them.
  if (!observing) {
    observing = true;
    AccessibilityInfo.addEventListener("screenReaderChanged", setEnabled);
    void AccessibilityInfo.isScreenReaderEnabled().then(setEnabled, () => undefined);
  }
  return () => {
    listeners.delete(listener);
  };
}

const read = () => enabled;

/** Whether VoiceOver or TalkBack is on, following the setting while the app is open. */
export function useScreenReaderEnabled(): boolean {
  return useSyncExternalStore(subscribe, read, read);
}
