import type { EnvironmentId } from "@t3tools/contracts";
import type {
  Artifact,
  ArtifactChange,
  ArtifactFile,
  ArtifactId,
  ArtifactStateInput,
  ArtifactTheme,
  ArtifactVersion,
} from "@t3tools/tasks-contracts/v1";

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

export interface ArtifactVersionKey {
  readonly environmentId: EnvironmentId;
  readonly id: ArtifactId;
  readonly version: number;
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

interface PageSave {
  readonly key: ArtifactVersionKey;
  pending: ArtifactStateInput["patch"] | undefined;
  running: Promise<void> | undefined;
}

const versionKey = (key: ArtifactVersionKey) => `${key.environmentId}\n${key.id}\n${key.version}`;
const dataUrl = (file: ArtifactFile) => `data:${file.mediaType};base64,${file.base64}`;

/**
 * The artifacts of each environment, live: the list, the versions on screen and their pictures.
 * Every view shares it, so a change costs one request however many show the artifact.
 */
export function createArtifactStore(options: ArtifactStoreOptions) {
  const environments = new Map<EnvironmentId, EnvironmentArtifacts>();
  const saves = new Map<string, PageSave>();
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

  const takePending = (entry: PageSave) => {
    const patch = entry.pending;
    entry.pending = undefined;
    return patch;
  };
  const save = async (entry: PageSave) => {
    const { environmentId, id, version } = entry.key;
    for (let patch = takePending(entry); patch; patch = takePending(entry)) {
      try {
        await rpc(environmentId).updateState({ id, version, patch });
      } catch (cause) {
        if (isDisconnectError(cause)) {
          // Kept for the reconnect, under what the page saved meanwhile.
          entry.pending = { ...patch, ...entry.pending };
          return;
        }
        options.onSaveRefused(entry.key, cause);
      }
    }
    saves.delete(versionKey(entry.key));
  };
  /** One request at a time per version, so an older patch never lands after a newer one. */
  const flush = (entry: PageSave) =>
    (entry.running ??= save(entry).finally(() => {
      entry.running = undefined;
    }));

  const pages = createKeyedLoads<ArtifactVersionKey, ArtifactPage>({
    keyOf: versionKey,
    load: async (key) => {
      // What the page saved a moment ago is part of what it shows next.
      const unsaved = saves.get(versionKey(key));
      if (unsaved) await flush(unsaved);
      const { environmentId, id } = key;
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
      return { version, assets: Object.fromEntries(files) };
    },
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
      for (const entry of saves.values())
        // A save that is failing right now puts its patch back first.
        if (entry.key.environmentId === environmentId)
          void Promise.resolve(entry.running).then(() => flush(entry));
    }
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
    publish(environment, {
      ...environment.list,
      artifacts: environment.list.artifacts.map((entry) =>
        entry.id === artifact.id && entry.currentVersion <= artifact.currentVersion
          ? artifact
          : entry,
      ),
    });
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
    pages,
    histories,
    thumbnails,
    /** Saves a patch of the page's state; patches made while one is on its way go together. */
    saveState: (key: ArtifactVersionKey, patch: ArtifactStateInput["patch"]) => {
      const id = versionKey(key);
      const entry = saves.get(id) ?? { key, pending: undefined, running: undefined };
      saves.set(id, entry);
      entry.pending = { ...entry.pending, ...patch };
      void flush(entry);
    },
    restore: async (key: ArtifactVersionKey, baseVersion: number) => {
      const { environmentId, id, version } = key;
      apply(environmentId, await rpc(environmentId).restoreVersion({ id, version, baseVersion }));
    },
    setArchived: async (environmentId: EnvironmentId, id: ArtifactId, archived: boolean) =>
      apply(environmentId, await rpc(environmentId).setArchived({ id, archived })),
  };
}
