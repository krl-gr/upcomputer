import { EnvironmentRpcUnavailableError } from "@t3tools/client-runtime/rpc";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  type Artifact,
  type ArtifactChange,
  ArtifactConflict,
  ArtifactId,
  type ArtifactUpdateInput,
  type ArtifactVersion,
  TaskError,
} from "@t3tools/tasks-contracts/v1";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";

import { resolveTasksWebAccess, type TasksWebRpcClient } from "../rpc/index.ts";
import { createArtifactSource } from "./artifactSource.ts";
import {
  type ArtifactCache,
  type ArtifactStoreOptions,
  type ArtifactVersionKey,
  createArtifactStore,
} from "./artifactStore.ts";

const environmentId = EnvironmentId.make("artifact-store-test");
const id = ArtifactId.make("a1");
const author = { kind: "user", id: null, name: "You" } as const;
const artifact = (currentVersion: number): Artifact => ({
  id,
  projectId: "p1" as never,
  title: "Metrics",
  tags: [],
  kind: "html",
  currentVersion,
  createdBy: author,
  sourceThreadId: null,
  sourceRunId: null,
  archivedAt: null,
  createdAt: "2026-12-22T10:00:00.000Z",
  updatedAt: "2026-12-22T10:00:00.000Z",
  lastChange: { author, summary: "", createdAt: "2026-12-22T10:00:00.000Z" },
});
const version: ArtifactVersion = {
  artifactId: id,
  version: 1,
  author,
  summary: "",
  createdAt: "2026-12-22T10:00:00.000Z",
  content: "<p>Hi</p>",
  data: null,
  state: null,
  assets: [{ name: "a.png", mediaType: "image/png", size: 1, hash: "h" }],
};

function harness(
  updateState: TasksWebRpcClient["artifacts"]["updateState"] = async () => {},
  options: Pick<ArtifactStoreOptions, "cache" | "pageKeep"> = {},
) {
  let emit: (change: ArtifactChange) => void = () => {};
  const stopped = vi.fn();
  const refused = vi.fn();
  const rpc = {
    list: vi.fn(async () => [artifact(1)] as ReadonlyArray<Artifact>),
    get: vi.fn(async () => artifact(1)),
    getVersion: vi.fn(async (input: { readonly version: number }) => ({
      ...version,
      version: input.version,
    })),
    listVersions: vi.fn(async () => []),
    update: vi.fn(async (input: Pick<ArtifactUpdateInput, "baseVersion" | "title">) => {
      if (input.baseVersion !== 2)
        throw new ArtifactConflict({
          artifactId: id,
          baseVersion: input.baseVersion,
          currentVersion: 2,
          content: "",
          data: null,
        });
      return { ...artifact(2), title: input.title ?? "Metrics" };
    }),
    restoreVersion: vi.fn(async () => artifact(4)),
    updateState: vi.fn(updateState),
    setArchived: vi.fn(async () => artifact(1)),
    createGuestLink: vi.fn(async () => ({ url: "https://owner.up.test/guest" })),
    endGuestLink: vi.fn(async () => {}),
    guestInput: vi.fn(async () => null),
    resolveGuestInput: vi.fn(async () => artifact(1)),
    thumbnail: vi.fn<TasksWebRpcClient["artifacts"]["thumbnail"]>(async () => null),
    asset: vi.fn(async (_input: { readonly name: string }) => ({
      mediaType: "image/png",
      base64: "AA==",
    })),
    subscribe: vi.fn((listener: (change: ArtifactChange) => void) => {
      emit = listener;
      return stopped;
    }),
  };
  const store = createArtifactStore({
    client: () => ({ artifacts: rpc }),
    onSaveRefused: refused,
    ...options,
  });
  return { emit: (change: ArtifactChange) => emit(change), refused, rpc, stopped, store };
}

function memoryCache() {
  const versions = new Map<number, ArtifactVersion>();
  const assets = new Map<string, string>();
  const cache: ArtifactCache = {
    readVersion: async (key: ArtifactVersionKey) => versions.get(key.version),
    writeVersion: async (key, written) => void versions.set(key.version, written),
    updateState: async (key, change) => {
      const kept = versions.get(key.version);
      if (kept) versions.set(key.version, { ...kept, state: change(kept.state) });
    },
    readAsset: async (hash) => assets.get(hash),
    writeAsset: async (hash, base64) => void assets.set(hash, base64),
    missingAssets: async (key) =>
      versions
        .get(key.version)
        ?.assets.map(({ hash }) => hash)
        .filter((hash) => !assets.has(hash)),
  };
  return { assets, cache, versions };
}

const offline = () =>
  Promise.reject(new EnvironmentRpcUnavailableError({ environmentId, message: "Offline" }));

const sync: ArtifactChange = { kind: "sync", sequence: 0, artifactIds: [] };
const key = { environmentId, id, version: 1 };

describe("artifact store", () => {
  it("reads the list on sync and every change, over one stream until the last reader leaves", async () => {
    const { emit, rpc, stopped, store } = harness();
    const created = vi.fn();
    const stopList = store.subscribeList(environmentId, () => {});
    const stopCreated = store.subscribeCreated(environmentId, created);
    expect(rpc.subscribe).toHaveBeenCalledTimes(1);
    emit(sync);
    await vi.waitFor(() => expect(store.readList(environmentId).artifacts).toHaveLength(1));
    expect(created).not.toHaveBeenCalled();

    rpc.list.mockResolvedValueOnce([artifact(2)]);
    emit({
      kind: "changed",
      sequence: 1,
      artifactIds: [id],
      created: { artifactId: id, threadId: null, title: "Metrics" },
    });
    await vi.waitFor(() =>
      expect(store.readList(environmentId).artifacts[0]?.currentVersion).toBe(2),
    );
    expect(created).toHaveBeenCalledExactlyOnceWith({
      artifactId: id,
      threadId: null,
      title: "Metrics",
    });

    stopList();
    expect(stopped).not.toHaveBeenCalled();
    stopCreated();
    expect(stopped).toHaveBeenCalledTimes(1);
  });

  it("marks a server without artifacts as unsupported, not as failed", async () => {
    const { emit, rpc, store } = harness();
    rpc.list.mockRejectedValue(new Error("Unknown request tag: upcomputer.artifacts.v1.list"));
    store.subscribeList(environmentId, () => {});
    emit(sync);
    await vi.waitFor(() => expect(store.readList(environmentId).unsupported).toBe(true));
    expect(store.readList(environmentId).failed).toBe(false);
  });

  it("shows a restored version ahead of its change event", async () => {
    const { emit, store } = harness();
    store.subscribeList(environmentId, () => {});
    emit(sync);
    await vi.waitFor(() => expect(store.readList(environmentId).loaded).toBe(true));
    await store.restore(key, 3);
    expect(store.readList(environmentId).artifacts[0]?.currentVersion).toBe(4);
  });

  it("renames an artifact that got a new version meanwhile, and sends nothing but the title", async () => {
    const { rpc, store } = harness();
    store.retryList(environmentId);
    await vi.waitFor(() => expect(store.readList(environmentId).loaded).toBe(true));
    await store.rename({ environmentId, id, version: 1 }, "Numbers");
    expect(rpc.update.mock.calls.map(([input]) => input)).toEqual([
      { id, baseVersion: 1, title: "Numbers" },
      { id, baseVersion: 2, title: "Numbers" },
    ]);
    expect(store.readList(environmentId).artifacts[0]).toMatchObject({
      title: "Numbers",
      currentVersion: 2,
    });
  });

  it("sends state patches one at a time, merged, and reads a version only after them", async () => {
    const first = Promise.withResolvers<void>();
    const { rpc, store } = harness((input) =>
      "a" in input.patch ? first.promise : Promise.resolve(),
    );
    store.saveState(key, { a: 1 }, false);
    store.saveState(key, { b: 1, c: 1 }, false);
    store.saveState(key, { b: 2 }, false);
    store.pages.subscribe(key, () => {});
    expect(rpc.updateState).toHaveBeenCalledTimes(1);
    expect(rpc.getVersion).not.toHaveBeenCalled();
    first.resolve();
    await vi.waitFor(() =>
      expect(store.pages.read(key).value).toEqual({
        version: { ...version, state: '{"a":1,"b":2,"c":1}' },
        assets: { "a.png": "data:image/png;base64,AA==" },
      }),
    );
    expect(rpc.updateState.mock.calls.map(([input]) => input.patch)).toEqual([
      { a: 1 },
      { b: 2, c: 1 },
    ]);
  });

  it("keeps what a page saved while disconnected and sends it on the next sync", async () => {
    let online = false;
    const { emit, refused, rpc, store } = harness(() =>
      online
        ? Promise.resolve()
        : Promise.reject(new EnvironmentRpcUnavailableError({ environmentId, message: "Offline" })),
    );
    store.subscribeList(environmentId, () => {});
    store.saveState(key, { a: 1 }, true);
    await vi.waitFor(() => expect(rpc.updateState).toHaveBeenCalledTimes(1));
    online = true;
    emit(sync);
    await vi.waitFor(() => expect(rpc.updateState).toHaveBeenCalledTimes(2));
    expect(rpc.updateState).toHaveBeenLastCalledWith({
      id,
      version: 1,
      patch: { a: 1 },
      latest: true,
    });
    expect(refused).not.toHaveBeenCalled();
  });

  it("gives a page built later everything the person did, also while it was loading", async () => {
    const answer = Promise.withResolvers<void>();
    const { rpc, store } = harness();
    store.pages.subscribe(key, () => {});
    await vi.waitFor(() => expect(store.pages.read(key).value).toBeDefined());
    store.saveState(key, { a: 1 }, true);
    expect(store.pages.read(key).value?.version.state).toBe('{"a":1}');

    // v2 arrives while the person still works in v1.
    const second = { ...key, version: 2 };
    const third = { ...key, version: 3 };
    rpc.getVersion.mockImplementation(async (input) => {
      await answer.promise;
      return { ...version, version: input.version, state: '{"a":1,"b":1}' };
    });
    store.pages.subscribe(second, () => {});
    await vi.waitFor(() => expect(rpc.getVersion).toHaveBeenCalledTimes(2));
    store.saveState(key, { b: 2 }, true);
    store.saveState(key, { c: 3 }, false);
    answer.resolve();
    await vi.waitFor(() =>
      expect(store.pages.read(second).value?.version.state).toBe('{"a":1,"b":2}'),
    );
    expect(store.pages.read(key).value?.version.state).toBe('{"a":1,"b":2,"c":3}');
    expect(store.pages.read(third).value).toBeUndefined();
  });

  it("asks for an artifact the list lacks, and again when it changes", async () => {
    const { emit, rpc, store } = harness();
    const single = { environmentId, id };
    rpc.get.mockRejectedValueOnce(new TaskError({ message: "None", code: "artifact_not_found" }));
    store.subscribeList(environmentId, () => {});
    store.singles.subscribe(single, () => {});
    await vi.waitFor(() =>
      expect(store.singles.read(single)).toEqual({ value: { artifact: null }, failed: false }),
    );
    emit({ kind: "changed", sequence: 1, artifactIds: [id] });
    await vi.waitFor(() =>
      expect(store.singles.read(single).value?.artifact?.currentVersion).toBe(1),
    );

    // A change during the read asks once more, so the older answer does not stay.
    const older = Promise.withResolvers<Artifact>();
    rpc.get.mockReturnValueOnce(older.promise).mockResolvedValueOnce(artifact(3));
    emit({ kind: "changed", sequence: 2, artifactIds: [id] });
    emit({ kind: "changed", sequence: 3, artifactIds: [id] });
    older.resolve(artifact(2));
    await vi.waitFor(() =>
      expect(store.singles.read(single).value?.artifact?.currentVersion).toBe(3),
    );
  });

  it("looks on the other connected computers only for what a link's own computer lacks", async () => {
    const other = EnvironmentId.make("other-computer");
    const own = harness();
    const elsewhere = harness();
    const servers = new Map([
      [environmentId, own],
      [other, elsewhere],
    ]);
    const store = createArtifactStore({
      client: (server) => ({ artifacts: servers.get(server)!.rpc }),
      onSaveRefused: () => {},
    });
    let connected = [environmentId, other];
    let connectionChanged = () => {};
    const open = () => {
      const source = createArtifactSource(
        {
          store,
          readAccess: () => resolveTasksWebAccess({ availability: "enabled" }),
          subscribeAccess: () => () => {},
          readConnected: () => connected,
          subscribeConnected: (listener) => {
            connectionChanged = listener;
            return () => {};
          },
        },
        { environmentId, id },
      );
      return { ...source, stop: source.subscribe(() => {}) };
    };
    const notFound = () =>
      Promise.reject(new TaskError({ message: "Not here", code: "artifact_not_found" }));

    // A list that does not load says nothing about the artifact, so its own computer is still asked.
    own.rpc.list.mockRejectedValueOnce(new Error("No list"));
    const unlisted = open();
    own.emit(sync);
    await vi.waitFor(() => expect(unlisted.read().artifact?.environmentId).toBe(environmentId));
    expect(elsewhere.rpc.get).not.toHaveBeenCalled();
    unlisted.stop();

    const usual = open();
    own.emit(sync);
    await vi.waitFor(() => expect(usual.read().artifact?.environmentId).toBe(environmentId));
    expect(elsewhere.rpc.get).not.toHaveBeenCalled();
    usual.stop();

    own.rpc.list.mockResolvedValue([]);
    own.rpc.get.mockImplementation(notFound);
    const moved = open();
    own.emit(sync);
    await vi.waitFor(() => expect(moved.read().artifact?.environmentId).toBe(other));
    // It follows that computer's changes, and stays on screen while the computer is away.
    elsewhere.rpc.list.mockResolvedValue([artifact(2)]);
    elsewhere.emit(sync);
    await vi.waitFor(() => expect(moved.read().artifact?.currentVersion).toBe(2));
    connected = [environmentId];
    connectionChanged();
    expect(moved.read().artifact?.currentVersion).toBe(2);
    moved.stop();

    elsewhere.rpc.list.mockResolvedValue([]);
    elsewhere.rpc.get.mockImplementation(notFound);
    connected = [environmentId, other];
    const nowhere = open();
    elsewhere.emit(sync);
    own.emit(sync);
    await vi.waitFor(() => expect(nowhere.read()).toMatchObject({ missing: true, failed: false }));
    nowhere.stop();
  });

  it("shows the setup a computer needs until a picture that waited for it is made", async () => {
    const { rpc, store } = harness();
    const setup = { need: "sandbox", command: "sudo up browser setup" } as const;
    const file = { mediaType: "image/png", base64: "AA==" };
    let blocked = true;
    rpc.thumbnail.mockImplementation(async (input) =>
      input.version === 1 || !blocked ? file : { setup },
    );
    const read = () => store.previewSetup.read(environmentId);
    onTestFinished(store.thumbnails.subscribe({ ...key, version: 2, theme: "dark" }, () => {}));
    await vi.waitFor(() => expect(read()).toEqual(setup));

    // A picture from before still loads, which does not mean the browser works again.
    const old = { ...key, theme: "dark" } as const;
    onTestFinished(store.thumbnails.subscribe(old, () => {}));
    await vi.waitFor(() => expect(store.thumbnails.read(old).value).toBeDefined());
    expect(read()).toEqual(setup);

    store.previewSetup.retry(environmentId);
    await vi.waitFor(() => expect(read()).toEqual(setup));
    blocked = false;
    store.previewSetup.retry(environmentId);
    await vi.waitFor(() =>
      expect(store.thumbnails.read({ ...old, version: 2 }).value).toBeDefined(),
    );
    expect(read()).toBeNull();
  });

  it("drops the setup when it was run while a waiting picture was off screen", async () => {
    const { rpc, store } = harness();
    const setup = { need: "sandbox", command: "sudo up browser setup" } as const;
    rpc.thumbnail.mockImplementationOnce(async () => ({ setup }));
    rpc.thumbnail.mockImplementation(async () => ({ mediaType: "image/png", base64: "AA==" }));
    const read = () => store.previewSetup.read(environmentId);
    const close = store.thumbnails.subscribe({ ...key, theme: "dark" }, () => {});
    await vi.waitFor(() => expect(read()).toEqual(setup));
    close();

    // By the next visit the artifact has a new version, so the one that waited is not asked for.
    onTestFinished(store.thumbnails.subscribe({ ...key, version: 2, theme: "dark" }, () => {}));
    await vi.waitFor(() => expect(read()).toBeNull());
  });

  it("reports a state the server refuses and does not send it again", async () => {
    const { emit, refused, rpc, store } = harness(() => Promise.reject(new Error("too large")));
    store.subscribeList(environmentId, () => {});
    store.saveState(key, { a: 1 }, true);
    await vi.waitFor(() => expect(refused).toHaveBeenCalledTimes(1));
    emit(sync);
    await vi.waitFor(() => expect(store.readList(environmentId).loaded).toBe(true));
    expect(rpc.updateState).toHaveBeenCalledTimes(1);
  });

  it("shows a kept version before the server answers, then takes its state and keeps new patches", async () => {
    const kept = memoryCache();
    kept.versions.set(1, { ...version, state: '{"a":1}' });
    kept.assets.set("h", "BB==");
    const answer = Promise.withResolvers<ArtifactVersion>();
    const { rpc, store } = harness(undefined, { cache: kept.cache });
    rpc.getVersion.mockReturnValue(answer.promise);
    store.pages.subscribe(key, () => {});
    await vi.waitFor(() =>
      expect(store.pages.read(key).value).toEqual({
        version: { ...version, state: '{"a":1}' },
        assets: { "a.png": "data:image/png;base64,BB==" },
      }),
    );
    store.saveState(key, { b: 1 }, true);
    answer.resolve({ ...version, state: '{"a":2}' });
    await vi.waitFor(() => expect(store.pages.read(key).value?.rebuild).toBe(1));
    expect(store.pages.read(key).value?.version.state).toBe('{"a":2,"b":1}');
    await vi.waitFor(() => expect(kept.versions.get(1)?.state).toBe('{"a":2,"b":1}'));
    expect(rpc.asset).not.toHaveBeenCalled();
  });

  it("leaves a running page alone when the server's state is the one it has", async () => {
    const kept = memoryCache();
    kept.versions.set(1, { ...version, state: '{"a":1,"b":2}', assets: [] });
    const { rpc, store } = harness(undefined, { cache: kept.cache });
    rpc.getVersion.mockResolvedValue({ ...version, state: '{"b":2,"a":1}' });
    const shown = vi.fn();
    store.pages.subscribe(key, shown);
    await vi.waitFor(() => expect(kept.versions.get(1)?.state).toBe('{"b":2,"a":1}'));
    expect(shown).toHaveBeenCalledTimes(1);
  });

  it("shows a kept version while disconnected and asks for its state on the next sync", async () => {
    const kept = memoryCache();
    kept.versions.set(1, { ...version, assets: [] });
    const { emit, rpc, store } = harness(undefined, { cache: kept.cache });
    rpc.getVersion.mockImplementation(offline);
    store.subscribeList(environmentId, () => {});
    store.pages.subscribe(key, () => {});
    await vi.waitFor(() => expect(rpc.getVersion).toHaveBeenCalledTimes(1));
    expect(store.pages.read(key)).toEqual({
      value: { version: { ...version, assets: [] }, assets: {} },
      failed: false,
    });
    rpc.getVersion.mockResolvedValue({ ...version, state: '{"a":1}' });
    emit(sync);
    await vi.waitFor(() => expect(store.pages.read(key).value?.version.state).toBe('{"a":1}'));
  });

  it("checks the state of a kept version when a sync comes while its files are read", async () => {
    const kept = memoryCache();
    kept.versions.set(1, { ...version, state: '{"a":1}' });
    const file = Promise.withResolvers<string>();
    const readAsset = vi.fn(() => file.promise);
    const { emit, rpc, store } = harness(undefined, { cache: { ...kept.cache, readAsset } });
    rpc.getVersion.mockResolvedValue({ ...version, state: '{"a":2}' });
    store.subscribeList(environmentId, () => {});
    store.pages.subscribe(key, () => {});
    await vi.waitFor(() => expect(readAsset).toHaveBeenCalled());
    emit(sync);
    await vi.waitFor(() => expect(store.readList(environmentId).loaded).toBe(true));
    expect(rpc.getVersion).not.toHaveBeenCalled();
    file.resolve("BB==");
    await vi.waitFor(() => expect(store.pages.read(key).value?.version.state).toBe('{"a":2}'));
    expect(rpc.getVersion).toHaveBeenCalledTimes(1);
  });

  it("checks a version opened again when the check of the last visit ends while its files are read", async () => {
    const kept = memoryCache();
    kept.versions.set(1, { ...version, state: '{"a":1}' });
    const file = Promise.withResolvers<string>();
    const readAsset = vi.fn(async () => "BB==");
    // The state on disk stays old, as when the visit read it before the check wrote it.
    const updateState = vi.fn(async () => {});
    const { rpc, store } = harness(undefined, { cache: { ...kept.cache, readAsset, updateState } });
    const first = Promise.withResolvers<ArtifactVersion>();
    rpc.getVersion.mockReturnValueOnce(first.promise);
    const leave = store.pages.subscribe(key, () => {});
    await vi.waitFor(() => expect(rpc.getVersion).toHaveBeenCalledTimes(1));
    leave();
    await Promise.resolve();
    readAsset.mockClear();
    readAsset.mockReturnValue(file.promise);
    rpc.getVersion.mockResolvedValue({ ...version, state: '{"a":2}' });
    store.pages.subscribe(key, () => {});
    await vi.waitFor(() => expect(readAsset).toHaveBeenCalled());
    first.resolve({ ...version, state: '{"a":2}' });
    await vi.waitFor(() => expect(updateState).toHaveBeenCalled());
    file.resolve("BB==");
    await vi.waitFor(() => expect(store.pages.read(key).value?.version.state).toBe('{"a":2}'));
  });

  it("asks a new version only for the files the last one did not have", async () => {
    const kept = memoryCache();
    const { rpc, store } = harness(undefined, { cache: kept.cache });
    store.pages.subscribe(key, () => {});
    await vi.waitFor(() => expect(kept.assets.has("h")).toBe(true));
    rpc.asset.mockClear();
    const [logo] = version.assets;
    rpc.getVersion.mockResolvedValue({
      ...version,
      version: 2,
      assets: [logo!, { ...logo!, name: "b.png", hash: "h2" }],
    });
    const second = { ...key, version: 2 };
    store.pages.subscribe(second, () => {});
    await vi.waitFor(() =>
      expect(Object.keys(store.pages.read(second).value?.assets ?? {})).toEqual(["a.png", "b.png"]),
    );
    expect(rpc.asset.mock.calls.map(([input]) => input)).toEqual([
      { id, version: 2, name: "b.png" },
    ]);
  });

  it("asks for no more files once one failed or the page was closed", async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const { rpc, store } = harness();
    const assets = Array.from({ length: 20 }, (_, index) => ({
      ...version.assets[0]!,
      name: `${index}.png`,
      hash: `h${index}`,
    }));
    rpc.getVersion.mockResolvedValue({ ...version, assets });
    const file = { mediaType: "image/png", base64: "AA==" };
    const settle = () => vi.advanceTimersByTimeAsync(0);
    /** Opens the page and leaves its first files on their way. */
    const open = async () => {
      const answers: Array<PromiseWithResolvers<typeof file>> = [];
      rpc.asset.mockClear();
      rpc.asset.mockImplementation(() => {
        const answer = Promise.withResolvers<typeof file>();
        answers.push(answer);
        return answer.promise;
      });
      const close = store.pages.subscribe(key, () => {});
      await settle();
      expect(answers).toHaveLength(6);
      return { answers, close };
    };

    const broken = await open();
    broken.answers[0]!.reject(new Error("Lost"));
    await settle();
    expect(store.pages.read(key).failed).toBe(true);
    for (const answer of broken.answers) answer.resolve(file);
    await settle();
    expect(rpc.asset).toHaveBeenCalledTimes(6);
    broken.close();
    await settle();

    const left = await open();
    left.close();
    await settle();
    for (const answer of left.answers) answer.resolve(file);
    await settle();
    expect(rpc.asset).toHaveBeenCalledTimes(6);

    rpc.asset.mockClear();
    rpc.asset.mockResolvedValue(file);
    store.pages.subscribe(key, () => {});
    await settle();
    expect(Object.keys(store.pages.read(key).value?.assets ?? {})).toHaveLength(20);
    expect(rpc.asset).toHaveBeenCalledTimes(20);
  });

  it("loads from the server when the cache fails", async () => {
    const broken = () => Promise.reject(new Error("disk"));
    const { rpc, store } = harness(undefined, {
      cache: {
        readVersion: broken,
        writeVersion: broken,
        updateState: broken,
        readAsset: broken,
        writeAsset: broken,
        missingAssets: broken,
      },
    });
    store.pages.subscribe(key, () => {});
    await vi.waitFor(() =>
      expect(store.pages.read(key).value?.assets).toEqual({
        "a.png": "data:image/png;base64,AA==",
      }),
    );
    expect(rpc.getVersion).toHaveBeenCalledTimes(1);
  });

  it("keeps a small page in memory, checks its state on return, and lets a large one go", async () => {
    const { rpc, store } = harness(undefined, { pageKeep: { pages: 1, maxLength: 100 } });
    store.pages.subscribe(key, () => {})();
    const stop = store.pages.subscribe(key, () => {});
    await vi.waitFor(() => expect(store.pages.read(key).value).toBeDefined());
    stop();
    await Promise.resolve();
    rpc.getVersion.mockResolvedValue({ ...version, state: '{"a":1}' });
    store.pages.subscribe(key, () => {})();
    expect(store.pages.read(key).value).toBeDefined();
    await vi.waitFor(() => expect(store.pages.read(key).value?.version.state).toBe('{"a":1}'));

    const large = { ...key, version: 2 };
    rpc.getVersion.mockResolvedValue({ ...version, version: 2, content: "x".repeat(200) });
    const leave = store.pages.subscribe(large, () => {});
    await vi.waitFor(() => expect(store.pages.read(large).value).toBeDefined());
    leave();
    await Promise.resolve();
    expect(store.pages.read(large).value).toBeUndefined();
    expect(store.pages.read(key).value).toBeDefined();
  });

  it("prefetches only while no page is being read, and stops when told to", async () => {
    const kept = memoryCache();
    const { rpc, store } = harness(undefined, { cache: kept.cache });
    const opening = Promise.withResolvers<ArtifactVersion>();
    rpc.getVersion.mockReturnValueOnce(opening.promise);
    rpc.get.mockResolvedValue(artifact(2));
    store.pages.subscribe(key, () => {});
    await vi.waitFor(() => expect(rpc.getVersion).toHaveBeenCalledTimes(1));
    const stopped = new AbortController();
    const abandoned = store.prefetchLatest({ environmentId, id }, stopped.signal);
    const prefetched = store.prefetchLatest({ environmentId, id }, new AbortController().signal);
    stopped.abort();
    await abandoned;
    expect(rpc.getVersion).toHaveBeenCalledTimes(1);
    opening.resolve({ ...version, assets: [] });
    await prefetched;
    expect(rpc.getVersion).toHaveBeenLastCalledWith({ id, version: 2 });
    expect(kept.assets.has("h")).toBe(true);
    expect(store.pages.read({ ...key, version: 2 }).value).toBeUndefined();
  });
});
