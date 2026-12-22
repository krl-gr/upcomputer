import { EnvironmentRpcUnavailableError } from "@t3tools/client-runtime/rpc";
import { EnvironmentId } from "@t3tools/contracts";
import {
  type Artifact,
  type ArtifactChange,
  ArtifactId,
  type ArtifactVersion,
} from "@t3tools/tasks-contracts/v1";
import { describe, expect, it, vi } from "vite-plus/test";

import type { TasksWebRpcClient } from "../rpc/index.ts";
import { createArtifactStore } from "./artifactStore.ts";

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

function harness(updateState: TasksWebRpcClient["artifacts"]["updateState"] = async () => {}) {
  let emit: (change: ArtifactChange) => void = () => {};
  const stopped = vi.fn();
  const refused = vi.fn();
  const rpc = {
    list: vi.fn(async () => [artifact(1)] as ReadonlyArray<Artifact>),
    getVersion: vi.fn(async () => version),
    listVersions: vi.fn(async () => []),
    restoreVersion: vi.fn(async () => artifact(4)),
    updateState: vi.fn(updateState),
    setArchived: vi.fn(async () => artifact(1)),
    thumbnail: vi.fn(async () => null),
    asset: vi.fn(async () => ({ mediaType: "image/png", base64: "AA==" })),
    subscribe: vi.fn((listener: (change: ArtifactChange) => void) => {
      emit = listener;
      return stopped;
    }),
  };
  const store = createArtifactStore({ client: () => ({ artifacts: rpc }), onSaveRefused: refused });
  return { emit: (change: ArtifactChange) => emit(change), refused, rpc, stopped, store };
}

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

  it("sends state patches one at a time, merged, and reads a version only after them", async () => {
    const first = Promise.withResolvers<void>();
    const { rpc, store } = harness((input) =>
      "a" in input.patch ? first.promise : Promise.resolve(),
    );
    store.saveState(key, { a: 1 });
    store.saveState(key, { b: 1, c: 1 });
    store.saveState(key, { b: 2 });
    store.pages.subscribe(key, () => {});
    expect(rpc.updateState).toHaveBeenCalledTimes(1);
    expect(rpc.getVersion).not.toHaveBeenCalled();
    first.resolve();
    await vi.waitFor(() =>
      expect(store.pages.read(key).value).toEqual({
        version,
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
    store.saveState(key, { a: 1 });
    await vi.waitFor(() => expect(rpc.updateState).toHaveBeenCalledTimes(1));
    online = true;
    emit(sync);
    await vi.waitFor(() => expect(rpc.updateState).toHaveBeenCalledTimes(2));
    expect(rpc.updateState).toHaveBeenLastCalledWith({ id, version: 1, patch: { a: 1 } });
    expect(refused).not.toHaveBeenCalled();
  });

  it("reports a state the server refuses and does not send it again", async () => {
    const { emit, refused, rpc, store } = harness(() => Promise.reject(new Error("too large")));
    store.subscribeList(environmentId, () => {});
    store.saveState(key, { a: 1 });
    await vi.waitFor(() => expect(refused).toHaveBeenCalledTimes(1));
    emit(sync);
    await vi.waitFor(() => expect(store.readList(environmentId).loaded).toBe(true));
    expect(rpc.updateState).toHaveBeenCalledTimes(1);
  });
});
