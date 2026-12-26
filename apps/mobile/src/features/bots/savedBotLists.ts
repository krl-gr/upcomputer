import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { Bot } from "@t3tools/tasks-contracts/v1";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const SavedBotList = Schema.fromJsonString(
  Schema.Struct({ environmentId: Schema.String, bots: Schema.Array(Bot) }),
);
const decodeSavedBotList = Schema.decodeUnknownOption(SavedBotList);
const encodeSavedBotList = Schema.encodeSync(SavedBotList);

export interface SavedBotStorage {
  /** Every computer's saved list, as stored. */
  readonly loadAll: () => Promise<ReadonlyArray<string>>;
  readonly save: (environmentId: EnvironmentId, payload: string) => Promise<void>;
}

interface Entry {
  readonly bots: ReadonlyArray<Bot> | null;
  readonly payload: string | null;
}

/**
 * Each computer's last bot list, kept on the phone so Chats can group bot chats at launch and
 * while the computer is away. A list loaded from the computer replaces it.
 */
export function createSavedBotLists(storage: SavedBotStorage) {
  const entries = new Map<EnvironmentId, Entry>();
  const listeners = new Set<() => void>();
  let version = 0;

  const notify = () => {
    version += 1;
    for (const listener of listeners) listener();
  };

  // Read once at launch, ahead of the first Chats render; a list saved or forgotten since wins.
  storage.loadAll().then(
    (payloads) => {
      let loaded = false;
      for (const payload of payloads) {
        const saved = Option.getOrNull(decodeSavedBotList(payload));
        const environmentId = saved?.environmentId as EnvironmentId | undefined;
        if (!saved || !environmentId || entries.has(environmentId)) continue;
        entries.set(environmentId, { bots: saved.bots, payload });
        loaded = true;
      }
      if (loaded) notify();
    },
    () => {},
  );

  return {
    /** The saved bots, or null while none are known. */
    read: (environmentId: EnvironmentId): ReadonlyArray<Bot> | null =>
      entries.get(environmentId)?.bots ?? null,
    save: (environmentId: EnvironmentId, bots: ReadonlyArray<Bot>) => {
      const previous = entries.get(environmentId);
      const payload = encodeSavedBotList({ environmentId, bots });
      entries.set(environmentId, { bots, payload });
      notify();
      if (payload !== previous?.payload) void storage.save(environmentId, payload).catch(() => {});
    },
    /** Drops the list from memory; removing the computer clears its stored copy. */
    forget: (environmentId: EnvironmentId) => {
      entries.set(environmentId, { bots: null, payload: null });
      notify();
    },
    version: () => version,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type SavedBotLists = ReturnType<typeof createSavedBotLists>;

// Loaded on first use, so this module stays free of the app runtime for the cleanup that imports it.
const runDatabase = async <A, E>(
  use: (
    database: import("../../persistence/mobile-database").MobileDatabase["Service"],
  ) => Effect.Effect<A, E>,
) => {
  const [{ runtime }, { MobileDatabase }] = await Promise.all([
    import("../../lib/runtime"),
    import("../../persistence/mobile-database"),
  ]);
  return runtime.runPromise(MobileDatabase.pipe(Effect.flatMap(use)));
};

export const savedBotLists = createSavedBotLists({
  loadAll: () => runDatabase((database) => database.listCache("bot-list")),
  save: (environmentId, payload) =>
    runDatabase((database) => database.saveCache(environmentId, "bot-list", "v1", 1, payload)),
});
