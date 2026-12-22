import type { ProductFlags } from "@t3tools/shared/productFlags";

interface SwitchStorage {
  getItem(key: string): string | null;
  setItemAsync(key: string, value: string): Promise<void>;
}

const STORAGE_KEY = "upcomputer.subagents-shown.v1";

/** The phone's own switch for the Subagents UI, off until the user turns it on. */
export function createSubagentsSwitch(storage: SwitchStorage) {
  const listeners = new Set<() => void>();
  let current: boolean | null = null;
  return {
    read(): boolean {
      if (current === null) {
        try {
          current = storage.getItem(STORAGE_KEY) === "true";
        } catch {
          current = false;
        }
      }
      return current;
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set(shown: boolean) {
      current = shown;
      for (const listener of listeners) listener();
      void storage.setItemAsync(STORAGE_KEY, String(shown)).catch(() => undefined);
    },
  };
}

/** Whether subagents show: always with the `subagents` flag, otherwise once turned on. */
export function areSubagentsShown(
  flags: Pick<ProductFlags, "subagents">,
  optedIn: boolean,
): boolean {
  return flags.subagents || optedIn;
}
