import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  type Artifact,
  type ArtifactChange,
  type ArtifactFile,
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

export interface ArtifactStoreOptions {
  readonly client: (environmentId: EnvironmentId) => {
    readonly artifacts: TasksWebRpcClient["artifacts"];
  };
  readonly onLoad?: (environmentId: EnvironmentId, artifacts: ReadonlyArray<Artifact>) => void;
  /** The server refused what a page saved, so it is lost. */
  readonly onSaveRefused: (key: ArtifactVersionKey, cause: unknown) => unknown;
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

const withPatch = (version: ArtifactVersion, patch: StatePatch): ArtifactVersion =>
  Object.keys(patch).length === 0
    ? version
    : {
        ...version,
        state: JSON.stringify({
          ...(version.state === null ? {} : (JSON.parse(version.state) as StatePatch)),
          ...patch,
        }),
      };

const isTaskError = Schema.is(TaskError);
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

  const send = async (saves: ArtifactWrites) => {
    const { environmentId, id } = saves.key;
    for (let write = saves.queue[0]; write; write = saves.queue[0]) {
      saves.sending = write;
      try {
        await rpc(environmentId).updateState({ id, ...write });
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

  const pages = createKeyedLoads<ArtifactVersionKey, ArtifactPage>({
    keyOf: versionKey,
    load: async (key) => {
      const { environmentId, id } = key;
      const unsaved = writes.get(artifactKey(key));
      const entry = { key, patch: {} as StatePatch };
      for (const write of unsaved?.queue ?? [])
        if (reaches(write, key.version)) entry.patch = { ...entry.patch, ...write.patch };
      reading.add(entry);
      try {
        if (unsaved) await flush(unsaved);
        const version = await rpc(environmentId).getVersion({ id, version: key.version });
        const files = await Promise.all(
          version.assets.map(
            async ({ name }) =>
              [
                name,
                dataUrl(await rpc(environmentId).asset({ id, version: key.version, name })),
              ] as const,
          ),
        );
        return { version: withPatch(version, entry.patch), assets: Object.fromEntries(files) };
      } finally {
        reading.delete(entry);
      }
    },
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
  const thumbnails = createKeyedLoads({
    keyOf: (key: ArtifactThumbnailKey) => `${versionKey(key)}\n${key.theme}`,
    load: async ({ environmentId, ...input }) => {
      const picture = await rpc(environmentId).thumbnail(input);
      return picture === null ? undefined : dataUrl(picture);
    },
    keep: 200,
    // The server's browser may still be on its way: about four minutes in all.
    retryDelay: (attempts) => (attempts < 6 ? 4_000 * 2 ** attempts : null),
  });

  const onChange = (environmentId: EnvironmentId, change: ArtifactChange) => {
    const environment = environmentOf(environmentId);
    if (change.kind === "sync") {
      for (const loads of [pages, histories, thumbnails]) loads.retryFailed();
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
    restore: async (key: ArtifactVersionKey, baseVersion: number) => {
      const { environmentId, id, version } = key;
      apply(environmentId, await rpc(environmentId).restoreVersion({ id, version, baseVersion }));
    },
    setArchived: async (environmentId: EnvironmentId, id: ArtifactId, archived: boolean) =>
      apply(environmentId, await rpc(environmentId).setArchived({ id, archived })),
  };
}
