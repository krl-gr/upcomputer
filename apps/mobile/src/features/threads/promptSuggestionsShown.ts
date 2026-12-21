import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";

// Up.computer: the phone's own switch over the computer's prompt suggestions, on by default.
const STORAGE_KEY = "upcomputer.prompt-suggestions-shown.v1";
const listeners = new Set<() => void>();
let current: boolean | null = null;

function read(): boolean {
  if (current === null) {
    try {
      current = SecureStore.getItem(STORAGE_KEY) !== "false";
    } catch {
      current = true;
    }
  }
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setPromptSuggestionsShown(shown: boolean) {
  current = shown;
  for (const listener of listeners) listener();
  void SecureStore.setItemAsync(STORAGE_KEY, String(shown)).catch(() => undefined);
}

/** Whether this phone's composer offers the computer's suggested next prompt. */
export function usePromptSuggestionsShown(): boolean {
  return useSyncExternalStore(subscribe, read, read);
}
