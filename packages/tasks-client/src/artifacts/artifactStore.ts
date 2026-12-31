import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { PreviewStreamHostSetup } from "@t3tools/contracts/preview";
import {
  type Artifact,
  type ArtifactAsset,
  type ArtifactChange,
  ArtifactConflict,
  type ArtifactFile,
  type ArtifactGuestResolveInput,
  type ArtifactId,
  type ArtifactStateInput,
  type ArtifactTheme,
  type ArtifactVersion,
  TaskError,
} from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";

import type { TasksWebRpcClient } from "../rpc/index.ts";
import { isUnknownMethodError } from "../rpc/unknownMethod.ts";
import { isDisconnectError } from "../state/taskPageLoader.ts";
import { createKeyedLoads } from "./keyedLoads.ts";

export interface ArtifactList {
  /** Every artifact of the environment, archived ones too. */
  readonly artifacts: ReadonlyArray<Artifact>;
  readonly loaded: boolean;
  /** The last load failed; the list keeps what it had. */
  readonly failed: boolean;
  /** The environment's server predates artifacts. */
  readonly unsupported: boolean;
}

const EMPTY_LIST: ArtifactList = {
  artifacts: [],
  loaded: false,
  failed: false,
  unsupported: false,
};

/** One version with everything its page needs. */
export interface ArtifactPage {
  readonly version: ArtifactVersion;
  /** The version's files as `data:` URLs, by name. */
  readonly assets: Readonly<Record<string, string>>;
  /**
   * Goes up when the server had a newer state than the kept page was built with. A running page
   * keeps its own state, so only one built again shows it.
   */
  readonly rebuild?: number;
}

export interface ArtifactKey {
  readonly environmentId: EnvironmentId;
  readonly id: ArtifactId;
}
export interface ArtifactVersionKey extends ArtifactKey {
  readonly version: number;
}
/** A chat artifacts are made in. */
export interface ArtifactChat {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}
export interface ArtifactThumbnailKey extends ArtifactVersionKey {
  readonly theme: ArtifactTheme;
}
export type ArtifactCreated = NonNullable<ArtifactChange["created"]>;

/**
 * Where versions stay between visits. What it cannot read counts as not there, and a write that
 * fails is dropped, so it may reject freely.
 */
export interface ArtifactCache {
  readonly readVersion: (key: ArtifactVersionKey) => Promise<ArtifactVersion | undefined>;
  /** Comes before the version's files: only files a kept version names are kept. */
  readonly writeVersion: (key: ArtifactVersionKey, version: ArtifactVersion) => Promise<void>;
  /** Changes the state of a version if it is there. */
  readonly updateState: (
    key: ArtifactVersionKey,
    change: (state: string | null) => string | null,
  ) => Promise<void>;
  /** The base64 of the file with this SHA-256. */
  readonly readAsset: (hash: string) => Promise<string | undefined>;
  readonly writeAsset: (hash: string, base64: string) => Promise<void>;
  /** The hashes of the version's files that are not there; undefined when the version is not. */
  readonly missingAssets: (key: ArtifactVersionKey) => Promise<ReadonlyArray<string> | undefined>;
}

export interface ArtifactStoreOptions {
  readonly client: (environmentId: EnvironmentId) => {
    readonly artifacts: TasksWebRpcClient["artifacts"];
  };
  readonly onLoad?: (environmentId: EnvironmentId, artifacts: ReadonlyArray<Artifact>) => void;
  /** The server refused what a page saved, so it is lost. */
  readonly onSaveRefused: (key: ArtifactVersionKey, cause: unknown) => unknown;
  readonly cache?: ArtifactCache;
  /** The pages that stay in memory after they are left, and how long, in characters, one may be. */
  readonly pageKeep?: { readonly pages: number; readonly maxLength: number };
}

interface EnvironmentArtifacts {
  list: ArtifactList;
  readonly listeners: Set<() => void>;
  readonly created: Set<(created: ArtifactCreated) => void>;
  loading: boolean;
  again: boolean;
  stopChanges: (() => void) | undefined;
}

type StatePatch = ArtifactStateInput["patch"];

interface StateWrite {
  readonly version: number;
  /** The page followed the latest version, so the patch belongs to newer ones too. */
  readonly latest: boolean;
  patch: StatePatch;
}

/** What the pages of one artifact saved and the server does not have yet, oldest first. */
interface ArtifactWrites {
  readonly key: ArtifactKey;
  readonly queue: StateWrite[];
  sending: StateWrite | undefined;
  running: Promise<void> | undefined;
}

const reaches = (write: Omit<StateWrite, "patch">, version: number) =>
  version === write.version || (write.latest && version > write.version);

const readState = (state: string | null) =>
  state === null ? {} : (JSON.parse(state) as StatePatch);

const patchState = (state: string | null, patch: StatePatch) =>
  Object.keys(patch).length === 0 ? state : JSON.stringify({ ...readState(state), ...patch });

const withPatch = (version: ArtifactVersion, patch: StatePatch): ArtifactVersion => ({
  ...version,
  state: patchState(version.state, patch),
});

/** Whether a page would start the same with either; the order of the keys says nothing. */
const sameState = (left: string | null, right: string | null) => {
  if (left === right) return true;
  const entries = (state: string | null) =>
    JSON.stringify(Object.entries(readState(state)).sort(([a], [b]) => (a < b ? -1 : 1)));
  return entries(left) === entries(right);
};

const pageLength = ({ version, assets }: ArtifactPage) =>
  [version.content, version.data, version.state, ...Object.values(assets)].reduce(
    (total, text) => total + (text?.length ?? 0),
    0,
  );

/** An artifact may hold hundreds of files: all at once would fill a phone's memory and the socket. */
const FILES_AT_ONCE = 6;

const nothing = () => undefined;

const isTaskError = Schema.is(TaskError);
const isConflict = Schema.is(ArtifactConflict);
const artifactKey = (key: ArtifactKey) => `${key.environmentId}\n${key.id}`;
const versionKey = (key: ArtifactVersionKey) => `${artifactKey(key)}\n${key.version}`;
const dataUrl = (file: ArtifactFile) => `data:${file.mediaType};base64,${file.base64}`;

/**
 * The artifacts of each environment, live: the list, the versions on screen and their pictures.
 * Every view shares it, so a change costs one request however many show the artifact.
 */
export function createArtifactStore(options: ArtifactStoreOptions) {
  const environments = new Map<EnvironmentId, EnvironmentArtifacts>();
  const writes = new Map<string, ArtifactWrites>();
  /** The versions being read, with what the person did since that the answer may not have. */
  const reading = new Set<{ readonly key: ArtifactVersionKey; patch: StatePatch }>();
  /** Prefetches that wait until nothing is being read. */
  const waiting = new Set<() => void>();
  /** The pages built from what was kept, whose state the server has not confirmed yet. */
  const unchecked = new Map<
    string,
    { readonly key: ArtifactVersionKey; running: Promise<void> | undefined }
  >();
  const { cache } = options;
  const rpc = (environmentId: EnvironmentId) => options.client(environmentId).artifacts;

  const environmentOf = (environmentId: EnvironmentId) => {
    let environment = environments.get(environmentId);
    if (!environment) {
      environment = {
        list: EMPTY_LIST,
        listeners: new Set(),
        created: new Set(),
        loading: false,
        again: false,
        stopChanges: undefined,
      };
      environments.set(environmentId, environment);
    }
    return environment;
  };

  const publish = (environment: EnvironmentArtifacts, list: ArtifactList) => {
    environment.list = list;
    for (const listener of environment.listeners) listener();
  };

  const refresh = async (
    environmentId: EnvironmentId,
    environment: EnvironmentArtifacts,
  ): Promise<void> => {
    if (environment.loading) {
      environment.again = true;
      return;
    }
    environment.loading = true;
    try {
      const artifacts = await rpc(environmentId).list({ includeArchived: true });
      options.onLoad?.(environmentId, artifacts);
      publish(environment, { artifacts, loaded: true, failed: false, unsupported: false });
    } catch (cause) {
      publish(
        environment,
        isUnknownMethodError(cause)
          ? { ...EMPTY_LIST, loaded: true, unsupported: true }
          : { ...environment.list, failed: true },
      );
    } finally {
      environment.loading = false;
    }
    if (environment.again) {
      environment.again = false;
      await refresh(environmentId, environment);
    }
  };

  /** The server has the write now: in its version, and in the current one if the page followed it. */
  const keepState = ({ environmentId, id }: ArtifactKey, write: StateWrite) => {
    if (!cache) return;
    const versions = new Set([write.version]);
    const current = environments
      .get(environmentId)
      ?.list.artifacts.find((artifact) => artifact.id === id)?.currentVersion;
    if (write.latest && current !== undefined) versions.add(current);
    for (const version of versions)
      void cache
        .updateState({ environmentId, id, version }, (state) => patchState(state, write.patch))
        .catch(nothing);
  };

  const send = async (saves: ArtifactWrites) => {
    const { environmentId, id } = saves.key;
    for (let write = saves.queue[0]; write; write = saves.queue[0]) {
      saves.sending = write;
      try {
        await rpc(environmentId).updateState({ id, ...write });
        keepState(saves.key, write);
      } catch (cause) {
        // It stays first in the queue, for the reconnect.
        if (isDisconnectError(cause)) return;
        options.onSaveRefused({ environmentId, id, version: write.version }, cause);
      }
      saves.queue.shift();
    }
    writes.delete(artifactKey(saves.key));
  };
  /** One request at a time per artifact, so an older patch never lands after a newer one. */
  const flush = (saves: ArtifactWrites) =>
    (saves.running ??= send(saves).finally(() => {
      saves.sending = undefined;
      saves.running = undefined;
    }));

  /** Runs `read` with what the person did in the version that the server may not have yet. */
  const whileReading = async <Value>(
    key: ArtifactVersionKey,
    read: (entry: { readonly patch: StatePatch }) => Promise<Value>,
  ): Promise<Value> => {
    const entry = { key, patch: {} as StatePatch };
    for (const write of writes.get(artifactKey(key))?.queue ?? [])
      if (reaches(write, key.version)) entry.patch = { ...entry.patch, ...write.patch };
    reading.add(entry);
    try {
      return await read(entry);
    } finally {
      reading.delete(entry);
      if (reading.size === 0) for (const resume of waiting) resume();
    }
  };

  /** The version as the server has it, after what was saved here has reached it. */
  const fetchVersion = async ({ environmentId, id, version }: ArtifactVersionKey) => {
    const unsaved = writes.get(artifactKey({ environmentId, id }));
    if (unsaved) await flush(unsaved);
    return rpc(environmentId).getVersion({ id, version });
  };

  const readAsset = async (key: ArtifactVersionKey, { name, hash, mediaType }: ArtifactAsset) => {
    const kept = await cache?.readAsset(hash).catch(nothing);
    if (kept !== undefined) return dataUrl({ mediaType, base64: kept });
    const { environmentId, id, version } = key;
    const file = await rpc(environmentId).asset({ id, version, name });
    void cache?.writeAsset(hash, file.base64).catch(nothing);
    return dataUrl(file);
  };

  /** Asks for the state of a page that is already up. Without an answer the page stays as it is. */
  const checkState = (key: ArtifactVersionKey) => {
    const name = versionKey(key);
    const check = unchecked.get(name) ?? { key, running: undefined };
    unchecked.set(name, check);
    check.running ??= whileReading(key, async (entry) => {
      const fresh = withPatch(await fetchVersion(key), entry.patch);
      unchecked.delete(name);
      void cache?.updateState(key, () => fresh.state).catch(nothing);
      pages.update((page, other) =>
        versionKey(other) !== name || sameState(page.version.state, fresh.state)
          ? page
          : {
              ...page,
              version: { ...page.version, state: fresh.state },
              rebuild: (page.rebuild ?? 0) + 1,
            },
      );
    })
      .catch(nothing)
      .finally(() => {
        check.running = undefined;
      });
  };

  const { pageKeep } = options;
  const pages = createKeyedLoads<ArtifactVersionKey, ArtifactPage>({
    keyOf: versionKey,
    load: (key, signal) =>
      whileReading(key, async (entry) => {
        const kept = cache && (await cache.readVersion(key).catch(nothing));
        const version = kept ?? (await fetchVersion(key));
        if (!kept) void cache?.writeVersion(key, withPatch(version, entry.patch)).catch(nothing);
        const files: Array<readonly [string, string]> = [];
        const unread = version.assets.entries();
        let failed = false;
        const readNext = async () => {
          for (const [index, asset] of unread) {
            if (failed || signal.aborted) return;
            try {
              files[index] = [asset.name, await readAsset(key, asset)];
            } catch (cause) {
              failed = true;
              throw cause;
            }
          }
        };
        await Promise.all(Array.from({ length: FILES_AT_ONCE }, readNext));
        if (signal.aborted) return undefined;
        // Only now: a check of an earlier visit that ends during the load says nothing of this page.
        if (kept) unchecked.set(versionKey(key), { key, running: undefined });
        return { version: withPatch(version, entry.patch), assets: Object.fromEntries(files) };
      }),
    onShow: (key, kept) => {
      if ((kept && pageKeep) || unchecked.has(versionKey(key))) checkState(key);
    },
    ...(pageKeep && {
      keep: pageKeep.pages,
      mayKeep: (page) => page !== undefined && pageLength(page) <= pageKeep.maxLength,
    }),
  });
  /** Artifacts a view names that the list does not hold: brand new ones, or past its limit. */
  const singles = createKeyedLoads<ArtifactKey, { readonly artifact: Artifact | null }>({
    keyOf: artifactKey,
    load: async ({ environmentId, id }) => {
      try {
        const artifact = await rpc(environmentId).get({ id });
        options.onLoad?.(environmentId, [artifact]);
        return { artifact };
      } catch (cause) {
        if (isTaskError(cause) && cause.code === "artifact_not_found") return { artifact: null };
        // The server predates artifacts, so it has none.
        if (isUnknownMethodError(cause)) return { artifact: null };
        throw cause;
      }
    },
  });
  /** Every artifact of a chat, also the ones past the list's limit. */
  const chats = createKeyedLoads<ArtifactChat, ReadonlyArray<Artifact>>({
    keyOf: ({ environmentId, threadId }) => `${environmentId}\n${threadId}`,
    load: ({ environmentId, threadId }) =>
      rpc(environmentId).list({ sourceThreadId: threadId, includeArchived: true }),
  });
  const histories = createKeyedLoads({
    // The key holds the current version, so a new one asks for a new history.
    keyOf: versionKey,
    load: ({ environmentId, id }: ArtifactVersionKey) => rpc(environmentId).listVersions({ id }),
  });
  /** What each computer needs before it can make pictures, and the versions that wait for one. */
  const setups = new Map<
    EnvironmentId,
    { readonly setup: PreviewStreamHostSetup; readonly waiting: Map<ArtifactId, number> }
  >();
  const setupListeners = new Set<() => void>();
  const setSetup = (key: ArtifactThumbnailKey, setup: PreviewStreamHostSetup | undefined) => {
    const known = setups.get(key.environmentId);
    if (setup === undefined) {
      // A picture from before the trouble says nothing: only one that waited, or of a newer version
      // than the one that waited, shows it is over.
      if (!known || key.version < (known.waiting.get(key.id) ?? Infinity)) return;
      setups.delete(key.environmentId);
    } else {
      const same = known?.setup.need === setup.need && known.setup.command === setup.command;
      if (same) {
        known.waiting.set(key.id, key.version);
        return;
      }
      setups.set(key.environmentId, { setup, waiting: new Map([[key.id, key.version]]) });
    }
    for (const listener of setupListeners) listener();
  };
  const thumbnails = createKeyedLoads({
    keyOf: (key: ArtifactThumbnailKey) => `${versionKey(key)}\n${key.theme}`,
    load: async (key: ArtifactThumbnailKey) => {
      const { environmentId, ...input } = key;
      const picture = await rpc(environmentId).thumbnail({ ...input, setup: true });
      const setup = picture !== null && "setup" in picture ? picture.setup : undefined;
      setSetup(key, setup);
      return picture === null || "setup" in picture ? undefined : dataUrl(picture);
    },
    keep: 200,
    // The server's browser may still be on its way: about four minutes in all.
    retryDelay: (attempts) => (attempts < 6 ? 4_000 * 2 ** attempts : null),
  });

  /** Waits until no page is being read; false once `signal` aborts. */
  const readsAreDone = async (signal: AbortSignal) => {
    while (reading.size > 0 && !signal.aborted) {
      const { promise, resolve } = Promise.withResolvers<void>();
      const resume = () => resolve();
      waiting.add(resume);
      signal.addEventListener("abort", resume);
      await promise;
      signal.removeEventListener("abort", resume);
      waiting.delete(resume);
    }
    return !signal.aborted;
  };
  /**
   * Brings what is missing of an artifact's current version into the cache, one file at a time, so
   * that a page the person opens never waits for more than one. Nothing of it stays in memory.
   */
  const prefetch = async (
    environmentId: EnvironmentId,
    { id, currentVersion, archivedAt }: Artifact,
    signal: AbortSignal,
  ) => {
    if (!cache || archivedAt !== null) return;
    const key = { environmentId, id, version: currentVersion };
    const known = await cache.missingAssets(key);
    if (known?.length === 0 || !(await readsAreDone(signal))) return;
    let version = known && (await cache.readVersion(key));
    if (!version) {
      version = await rpc(environmentId).getVersion({ id, version: currentVersion });
      await cache.writeVersion(key, version);
    }
    const missing = new Set(await cache.missingAssets(key));
    for (const { name, hash } of version.assets) {
      if (!missing.delete(hash)) continue;
      if (!(await readsAreDone(signal))) return;
      const file = await rpc(environmentId).asset({ id, version: currentVersion, name });
      await cache.writeAsset(hash, file.base64);
    }
  };

  const onChange = (environmentId: EnvironmentId, change: ArtifactChange) => {
    const environment = environmentOf(environmentId);
    if (change.kind === "sync") {
      for (const loads of [pages, histories, thumbnails]) loads.retryFailed();
      for (const [name, { key, running }] of unchecked) {
        if (key.environmentId !== environmentId) continue;
        // One that is failing right now ends first.
        void Promise.resolve(running).then(() => {
          // One that is not up is checked when it is shown.
          if (unchecked.has(name) && pages.read(key).value !== undefined) checkState(key);
        });
      }
      for (const saves of writes.values())
        // A save that is failing right now ends first.
        if (saves.key.environmentId === environmentId)
          void Promise.resolve(saves.running).then(() => flush(saves));
    }
    singles.refresh(
      (key) =>
        key.environmentId === environmentId &&
        (change.kind === "sync" || change.artifactIds.includes(key.id)),
    );
    chats.refresh((chat) => chat.environmentId === environmentId);
    void refresh(environmentId, environment);
    if (change.created) for (const listener of environment.created) listener(change.created);
  };

  /** The stream runs while anything listens to the environment. */
  const listen = <Listener>(
    environmentId: EnvironmentId,
    listeners: Set<Listener>,
    listener: Listener,
  ) => {
    const environment = environmentOf(environmentId);
    listeners.add(listener);
    environment.stopChanges ??= rpc(environmentId).subscribe(
      (change) => onChange(environmentId, change),
      () => {
        if (!environment.list.loaded) void refresh(environmentId, environment);
      },
    );
    return () => {
      listeners.delete(listener);
      if (environment.listeners.size > 0 || environment.created.size > 0) return;
      environment.stopChanges?.();
      environment.stopChanges = undefined;
    };
  };

  /** Shows a write's answer at once, ahead of the change it causes. */
  const apply = (environmentId: EnvironmentId, artifact: Artifact) => {
    const environment = environmentOf(environmentId);
    const newer = (entry: Artifact) =>
      entry.id === artifact.id && entry.currentVersion <= artifact.currentVersion
        ? artifact
        : entry;
    publish(environment, {
      ...environment.list,
      artifacts: environment.list.artifacts.map(newer),
    });
    singles.update((single, key) =>
      key.environmentId === environmentId && single.artifact
        ? { artifact: newer(single.artifact) }
        : single,
    );
    chats.update((artifacts, chat) =>
      chat.environmentId === environmentId ? artifacts.map(newer) : artifacts,
    );
  };

  return {
    readList: (environmentId: EnvironmentId): ArtifactList =>
      environments.get(environmentId)?.list ?? EMPTY_LIST,
    subscribeList: (environmentId: EnvironmentId, listener: () => void) =>
      listen(environmentId, environmentOf(environmentId).listeners, listener),
    /** Calls back once for each artifact made while listening. */
    subscribeCreated: (
      environmentId: EnvironmentId,
      listener: (created: ArtifactCreated) => void,
    ) => listen(environmentId, environmentOf(environmentId).created, listener),
    retryList: (environmentId: EnvironmentId) =>
      void refresh(environmentId, environmentOf(environmentId)),
    singles,
    chats,
    pages,
    histories,
    thumbnails,
    /** The command a computer needs before it can make thumbnails, once it answered so. */
    previewSetup: {
      read: (environmentId: EnvironmentId) => setups.get(environmentId)?.setup ?? null,
      subscribe: (listener: () => void) => {
        setupListeners.add(listener);
        return () => void setupListeners.delete(listener);
      },
      /** Asks again for the pictures on screen. The command shows again if it is still needed. */
      retry: (environmentId: EnvironmentId) => {
        if (setups.delete(environmentId)) for (const listener of setupListeners) listener();
        thumbnails.retryFailed();
      },
    },
    /**
     * Saves a patch of the page's state; patches made while one is on its way go together.
     * `latest` says the page followed the latest version, not one the person picked.
     */
    saveState: (key: ArtifactVersionKey, patch: StatePatch, latest: boolean) => {
      const { environmentId, id, version } = key;
      const name = artifactKey(key);
      const saves = writes.get(name) ?? {
        key: { environmentId, id },
        queue: [],
        sending: undefined,
        running: undefined,
      };
      writes.set(name, saves);
      const last = saves.queue.at(-1);
      if (last && last !== saves.sending && last.version === version && last.latest === latest)
        last.patch = { ...last.patch, ...patch };
      else saves.queue.push({ version, latest, patch });
      void flush(saves);

      // A page that is built again starts from its loaded version, so that has to keep up.
      const holds = (other: ArtifactVersionKey) =>
        artifactKey(other) === name && reaches({ version, latest }, other.version);
      pages.update((page, other) =>
        holds(other) ? { ...page, version: withPatch(page.version, patch) } : page,
      );
      for (const entry of reading) if (holds(entry.key)) entry.patch = { ...entry.patch, ...patch };
    },
    /** Brings the newest artifact of a chat into the cache. */
    prefetchNewest: async (chat: ArtifactChat, signal: AbortSignal) => {
      const { environmentId, threadId } = chat;
      const newest = await rpc(environmentId).list({ sourceThreadId: threadId, limit: 1 });
      // A server that predates the filter lists every chat's.
      const artifact = newest.find(({ sourceThreadId }) => sourceThreadId === threadId);
      if (artifact) await prefetch(environmentId, artifact, signal);
    },
    /** Brings the latest version of an artifact into the cache. */
    prefetchLatest: async ({ environmentId, id }: ArtifactKey, signal: AbortSignal) =>
      prefetch(environmentId, await rpc(environmentId).get({ id }), signal),
    restore: async (key: ArtifactVersionKey, baseVersion: number) => {
      const { environmentId, id, version } = key;
      apply(environmentId, await rpc(environmentId).restoreVersion({ id, version, baseVersion }));
    },
    rename: async ({ environmentId, id, version }: ArtifactVersionKey, title: string) => {
      const save = (baseVersion: number) => rpc(environmentId).update({ id, baseVersion, title });
      // A title does not depend on the page, so a version saved meanwhile is no reason to refuse.
      const artifact = await save(version).catch((cause: unknown) => {
        if (isConflict(cause)) return save(cause.currentVersion);
        throw cause;
      });
      options.onLoad?.(environmentId, [artifact]);
      apply(environmentId, artifact);
    },
    setArchived: async (environmentId: EnvironmentId, id: ArtifactId, archived: boolean) =>
      apply(environmentId, await rpc(environmentId).setArchived({ id, archived })),
    createGuestLink: async ({ environmentId, id }: ArtifactKey) =>
      (await rpc(environmentId).createGuestLink({ id })).url,
    endGuestLink: ({ environmentId, id }: ArtifactKey) => rpc(environmentId).endGuestLink({ id }),
    /** What the guest did and the owner has not decided on; null when nothing waits. */
    readGuestInput: ({ environmentId, id }: ArtifactKey) => rpc(environmentId).guestInput({ id }),
    resolveGuestInput: async (environmentId: EnvironmentId, input: ArtifactGuestResolveInput) =>
      apply(environmentId, await rpc(environmentId).resolveGuestInput(input)),
  };
}
