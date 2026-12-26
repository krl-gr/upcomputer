import * as Schema from "effect/Schema";
import * as SecureStore from "expo-secure-store";

/** What the phone keeps of a tab. A terminal's shell and a task's run filter end with the app. */
const SavedTab = Schema.Struct({
  id: Schema.String,
  opener: Schema.optional(Schema.String),
  task: Schema.optional(
    Schema.Struct({
      environmentId: Schema.String,
      taskId: Schema.String,
      title: Schema.optional(Schema.String),
    }),
  ),
  artifact: Schema.optional(
    Schema.Struct({
      environmentId: Schema.String,
      artifactId: Schema.String,
      title: Schema.optional(Schema.String),
    }),
  ),
});
export type SavedTab = typeof SavedTab.Type;

const SavedChats = Schema.Record(Schema.String, Schema.Array(SavedTab));

const STORAGE_KEY = "upcomputer.side-panel-tabs.v1";
/** The chats whose tabs are kept, the latest changed ones. */
const MAX_CHATS = 20;

const decode = Schema.decodeUnknownOption(Schema.fromJsonString(SavedChats));
const encodeTab = Schema.encodeSync(SavedTab);

let current: typeof SavedChats.Type | null = null;

function read(): typeof SavedChats.Type {
  if (current === null) {
    try {
      const decoded = decode(SecureStore.getItem(STORAGE_KEY));
      current = decoded._tag === "Some" ? decoded.value : {};
    } catch {
      current = {};
    }
  }
  return current;
}

export function readSavedTabs(threadKey: string): ReadonlyArray<SavedTab> {
  return read()[threadKey] ?? [];
}

export function saveTabs(threadKey: string, tabs: ReadonlyArray<SavedTab>) {
  const kept = tabs.map((tab) => encodeTab(tab));
  if (JSON.stringify(kept) === JSON.stringify(readSavedTabs(threadKey))) return;
  const { [threadKey]: _, ...others } = read();
  current = Object.fromEntries([
    ...Object.entries(others).slice(kept.length === 0 ? 0 : 1 - MAX_CHATS),
    ...(kept.length === 0 ? [] : [[threadKey, kept] as const]),
  ]);
  write();
}

/** Drops a removed computer's chats, and the tabs other chats have of its tasks and artifacts. */
export function forgetSavedTabs(environmentId: string) {
  current = Object.fromEntries(
    Object.entries(read()).flatMap(([threadKey, tabs]) => {
      if (threadKey.startsWith(`${environmentId}:`)) return [];
      const kept = tabs.filter(
        (tab) => (tab.task ?? tab.artifact)?.environmentId !== environmentId,
      );
      return kept.length === 0 ? [] : [[threadKey, kept] as const];
    }),
  );
  write();
}

function write() {
  void SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(current)).catch(() => undefined);
}
