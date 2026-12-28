import * as NodeCrypto from "node:crypto";

import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  type ArtifactStoreOptions,
  createArtifactStore,
} from "@t3tools/tasks-client/artifacts/artifactStore";
import { type Artifact, ArtifactId, type ArtifactVersion } from "@t3tools/tasks-contracts/v1";
import type { NetworkState } from "expo-network";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { type ArtifactCacheFiles, createArtifactDiskCache } from "./artifactDiskCache";
import { createArtifactPrefetch } from "./artifactPrefetch";

const disk = new Map<string, Buffer>();
const read = (name: string) => {
  const bytes = disk.get(name);
  if (!bytes) throw new Error(`No file ${name}`);
  return bytes;
};
const files: ArtifactCacheFiles = {
  list: () => [...disk.keys()],
  size: (name) => read(name).length,
  remove: (name) => {
    read(name);
    disk.delete(name);
  },
  readText: async (name) => read(name).toString("utf8"),
  writeText: async (name, text) => void disk.set(name, Buffer.from(text)),
  readBase64: async (name) => read(name).toString("base64"),
  writeBase64: async (name, base64) => void disk.set(name, Buffer.from(base64, "base64")),
  sha256: async (name) => NodeCrypto.createHash("sha256").update(read(name)).digest("hex"),
};
const openCache = (maxBytes?: number) => createArtifactDiskCache(async () => files, maxBytes);

const home = EnvironmentId.make("home");
const work = EnvironmentId.make("work");
const id = ArtifactId.make("a1");
const file = (text: string) => {
  const bytes = Buffer.from(text.repeat(1_000));
  return {
    base64: bytes.toString("base64"),
    hash: NodeCrypto.createHash("sha256").update(bytes).digest("hex"),
  };
};
const logo = file("logo");
const photo = file("photo");
const version = (number: number, files: ReadonlyArray<{ hash: string }>): ArtifactVersion => ({
  artifactId: id,
  version: number,
  author: { kind: "user", id: null, name: "You" },
  summary: "",
  createdAt: "2026-12-28T10:00:00.000Z",
  content: "<p>Hi</p>",
  data: null,
  state: null,
  assets: files.map(({ hash }, index) => ({
    name: `${index}.png`,
    mediaType: "image/png",
    size: 1,
    hash,
  })),
});
const key = (number: number, environmentId = home) => ({ environmentId, id, version: number });

type Cache = ReturnType<typeof openCache>;
async function put(cache: Cache, where: ReturnType<typeof key>, files: ReadonlyArray<typeof logo>) {
  await cache.writeVersion(where, version(where.version, files));
  for (const { hash, base64 } of files) await cache.writeAsset(hash, base64);
}

beforeEach(() => disk.clear());

describe("artifact disk cache", () => {
  it("gives back versions, their latest state and their files after a restart", async () => {
    const cache = openCache();
    await put(cache, key(1), [logo]);
    await cache.updateState(key(1), () => '{"a":1}');

    const restarted = openCache();
    expect(await restarted.readVersion(key(1))).toEqual({
      ...version(1, [logo]),
      state: '{"a":1}',
    });
    expect(await restarted.readAsset(logo.hash)).toBe(logo.base64);
    expect(await restarted.missingAssets(key(1))).toEqual([]);
    expect(await restarted.readVersion(key(1, work))).toBeUndefined();
  });

  it("lets the least recently used version go over its budget, and keeps the files others share", async () => {
    // Room for two of these versions with the shared file and one of their own.
    const cache = openCache(11_000);
    await put(cache, key(1), [logo, file("one")]);
    await put(cache, key(2), [logo, file("two")]);
    await cache.readVersion(key(1));
    await put(cache, key(3), [logo, file("333")]);

    expect(await cache.readVersion(key(2))).toBeUndefined();
    expect(files.list()).not.toContain(file("two").hash);
    expect(await cache.missingAssets(key(1))).toEqual([]);
    expect(await cache.missingAssets(key(3))).toEqual([]);
  });

  it("counts a broken file as missing and takes it again", async () => {
    const cache = openCache();
    await put(cache, key(1), [logo]);
    disk.set(logo.hash, Buffer.from("torn"));
    expect(await cache.readAsset(logo.hash)).toBeUndefined();
    expect(await cache.missingAssets(key(1))).toEqual([logo.hash]);
    await cache.writeAsset(logo.hash, logo.base64);
    expect(await cache.readAsset(logo.hash)).toBe(logo.base64);

    const content = files.list().find((name) => /^v\d+\.json$/.test(name))!;
    disk.set(content, Buffer.from('{"version":'));
    expect(await cache.readVersion(key(1))).toBeUndefined();
    await put(cache, key(1), [logo]);
    expect(await cache.readVersion(key(1))).toEqual(version(1, [logo]));

    disk.set("index.json", Buffer.from("{"));
    const restarted = openCache();
    expect(await restarted.readVersion(key(1))).toBeUndefined();
    expect(files.list()).toEqual(["index.json"]);
  });

  it("forgets a removed computer with the files only it had", async () => {
    const cache = openCache();
    await put(cache, key(1), [logo]);
    await put(cache, key(1, work), [logo, photo]);
    await cache.clearEnvironment(work);
    // An answer that was still on its way.
    await cache.writeAsset(photo.hash, photo.base64);

    expect(await cache.readVersion(key(1, work))).toBeUndefined();
    expect(files.list()).not.toContain(photo.hash);
    expect(await cache.missingAssets(key(1))).toEqual([]);
  });

  it("names no file after a hash that is not one", async () => {
    const cache = openCache();
    await put(cache, key(1), [{ hash: "../../documents/x", base64: logo.base64 }]);
    expect(await cache.readAsset("../../documents/x")).toBeUndefined();
    expect(await cache.missingAssets(key(1))).toEqual([]);
    expect(files.list().toSorted()).toEqual(["index.json", "v1.json", "v1.state.json"]);
  });
});

describe("artifact prefetch", () => {
  const threadId = ThreadId.make("t1");
  const chat = { environmentId: home, threadId };
  // oxlint-disable-next-line typescript/no-unsafe-enum-assignment -- expo-network is a type-only import here so the test never loads the native module; the string is the enum member's runtime value
  const wifi = { isConnected: true, type: "WIFI" } as NetworkState;
  // oxlint-disable-next-line typescript/no-unsafe-enum-assignment -- as above
  const cellular = { isConnected: true, type: "CELLULAR" } as NetworkState;

  function harness(first: NetworkState) {
    let state = first;
    let tell: (next: NetworkState) => void = () => {};
    const artifact = {
      id,
      currentVersion: 2,
      archivedAt: null,
      sourceThreadId: threadId,
    } as Artifact;
    const rpc = {
      list: vi.fn(async () => [artifact]),
      get: vi.fn(async () => artifact),
      getVersion: vi.fn(async () => version(2, [logo])),
      asset: vi.fn(async () => ({ mediaType: "image/png", base64: logo.base64 })),
    };
    const cache = openCache();
    const store = createArtifactStore({
      client: () => ({ artifacts: rpc }) as unknown as ReturnType<ArtifactStoreOptions["client"]>,
      onSaveRefused: () => {},
      cache,
    });
    const start = createArtifactPrefetch({
      store,
      network: {
        readNetworkState: async () => state,
        subscribeState: (listener) => {
          tell = listener;
          return () => {};
        },
      },
    });
    const change = (next: NetworkState) => {
      state = next;
      tell(next);
    };
    return { cache, rpc, start, tell: change };
  }

  it("waits for Wi-Fi, then brings the chat's newest artifact to the disk once", async () => {
    const { cache, rpc, start, tell } = harness(cellular);
    start(chat, [{ environmentId: home, id }]);
    await Promise.resolve();
    await Promise.resolve();
    expect(rpc.list).not.toHaveBeenCalled();
    tell(wifi);
    await vi.waitFor(() => expect(rpc.get).toHaveBeenCalledTimes(1));
    expect(await cache.missingAssets(key(2))).toEqual([]);

    start(chat, []);
    await vi.waitFor(() => expect(rpc.list).toHaveBeenCalledTimes(2));
    expect(await cache.missingAssets(key(2))).toEqual([]);
    expect(rpc.getVersion).toHaveBeenCalledTimes(1);
    expect(rpc.asset).toHaveBeenCalledTimes(1);
  });

  it("stops before the next file when the chat is left or the network turns cellular", async () => {
    for (const leave of ["stop", "cellular"] as const) {
      const { rpc, start, tell } = harness(wifi);
      const answer = Promise.withResolvers<ArtifactVersion>();
      rpc.getVersion.mockReturnValue(answer.promise);
      const stop = start(chat, [{ environmentId: home, id }]);
      await vi.waitFor(() => expect(rpc.getVersion).toHaveBeenCalledTimes(1));
      if (leave === "stop") stop();
      else tell(cellular);
      answer.resolve(version(2, [logo]));
      await vi.waitFor(() => expect(files.list()).toContain("index.json"));
      expect(rpc.asset).not.toHaveBeenCalled();
      expect(rpc.get).not.toHaveBeenCalled();
      disk.clear();
    }
  });
});
