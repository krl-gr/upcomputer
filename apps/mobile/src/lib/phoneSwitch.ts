import { useSyncExternalStore } from "react";

/** The part of expo-secure-store a switch is kept in. */
export interface PhoneSwitchStorage {
  readonly getItem: (key: string) => string | null;
  readonly setItemAsync: (key: string, value: string) => Promise<void>;
}

/** Up.computer: a setting of this phone alone, on or off, kept outside upstream's preferences. */
export function createPhoneSwitch(storage: PhoneSwitchStorage, key: string, defaultValue: boolean) {
  const listeners = new Set<() => void>();
  let current: boolean | null = null;

  function read(): boolean {
    if (current === null) {
      try {
        const stored = storage.getItem(key);
        current = stored === null ? defaultValue : stored === "true";
      } catch {
        current = defaultValue;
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

  return {
    read,
    set(value: boolean) {
      current = value;
      for (const listener of listeners) listener();
      void storage.setItemAsync(key, String(value)).catch(() => undefined);
    },
    useValue: () => useSyncExternalStore(subscribe, read, read),
  };
}
