import * as Schema from "effect/Schema";
import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";

const RecentIds = Schema.Array(Schema.String);
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(RecentIds));
const STORAGE_KEY = "upcomputer.thread-group-recents.v1";
/** More than the picker shows, so a group that is gone does not leave the section short. */
const MAX_RECENT_GROUPS = 8;
const NONE: ReadonlyArray<string> = [];

const listeners = new Set<() => void>();
let current: ReadonlyArray<string> | null = null;

export function withRecentThreadGroup(ids: ReadonlyArray<string>, id: string) {
  return [id, ...ids.filter((candidate) => candidate !== id)].slice(0, MAX_RECENT_GROUPS);
}

export function readRecentThreadGroupIds(): ReadonlyArray<string> {
  if (current === null) {
    try {
      const decoded = decode(SecureStore.getItem(STORAGE_KEY));
      current = decoded._tag === "Some" ? decoded.value : NONE;
    } catch {
      current = NONE;
    }
  }
  return current;
}

export function recordRecentThreadGroup(id: string) {
  current = withRecentThreadGroup(readRecentThreadGroupIds(), id);
  for (const listener of listeners) listener();
  void SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(current)).catch(() => undefined);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useRecentThreadGroupIds() {
  return useSyncExternalStore(subscribe, readRecentThreadGroupIds, readRecentThreadGroupIds);
}
