import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type {
  ArtifactCache,
  ArtifactVersionKey,
} from "@t3tools/tasks-client/artifacts/artifactStore";
import { ArtifactId, ArtifactVersion } from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";

import { writeFileAtomically } from "../../lib/atomic-file";
import { coalescedRun } from "../../lib/coalescedRun";
import { SerializedAsyncQueue } from "../../lib/serialized-async-queue";

const DIRECTORY = "artifacts-cache";
const INDEX_FILE = "index.json";
const MAX_BYTES = 250 * 1024 * 1024;
/** A hash names a file, so nothing else may stand in for one. */
const SHA256 = /^[0-9a-f]{64}$/;

const Entry = Schema.Struct({
  environmentId: EnvironmentId,
  id: ArtifactId,
  version: Schema.Int,
  /** Its files' name: `<file>.json` never changes, `<file>.state.json` does. */
  file: Schema.String,
  bytes: Schema.Number,
  stateBytes: Schema.Number,
  hashes: Schema.Array(Schema.String),
});
type Entry = typeof Entry.Type;

const Index = Schema.Struct({
  nextFile: Schema.Int,
  /** The least recently used first. */
  versions: Schema.Array(Entry),
  /** The size of each file that is there, by its hash. */
  assets: Schema.Record(Schema.String, Schema.Number),
});

const decodeIndex = Schema.decodeUnknownSync(Schema.fromJsonString(Index));
const decodeVersion = Schema.decodeUnknownSync(ArtifactVersion);

const nothing = () => undefined;

/** The cache's one directory. Reading or deleting a file that is not there throws. */
export interface ArtifactCacheFiles {
  readonly list: () => ReadonlyArray<string>;
  readonly size: (name: string) => number;
  readonly remove: (name: string) => void;
  readonly readText: (name: string) => Promise<string>;
  /** Leaves the file as it was, or as it should be. */
  readonly writeText: (name: string, text: string) => Promise<void>;
  readonly readBase64: (name: string) => Promise<string>;
  readonly writeBase64: (name: string, base64: string) => Promise<void>;
  readonly sha256: (name: string) => Promise<string>;
}

async function openCacheDirectory(): Promise<ArtifactCacheFiles> {
  const { Directory, File, Paths } = await import("expo-file-system");
  const directory = new Directory(Paths.cache, DIRECTORY);
  directory.create({ idempotent: true, intermediates: true });
  const fileOf = (name: string) => new File(directory, name);
  return {
    list: () => directory.list().map(({ name }) => name),
    size: (name) => fileOf(name).size,
    remove: (name) => fileOf(name).delete(),
    readText: (name) => fileOf(name).text(),
    writeText: (name, text) => writeFileAtomically(fileOf(name), text),
    readBase64: (name) => fileOf(name).base64(),
    writeBase64: async (name, base64) => {
      const file = fileOf(name);
      file.create({ intermediates: true, overwrite: true });
      await file.write(base64, { encoding: "base64" });
    },
    sha256: (name) => fileOf(name).digest("SHA-256"),
  };
}

const removeFile = (files: ArtifactCacheFiles, name: string) => {
  try {
    files.remove(name);
  } catch {
    // Gone already, or the next start deletes what the index does not name.
  }
};

async function openDisk(files: ArtifactCacheFiles) {
  let index: typeof Index.Type = { nextFile: 1, versions: [], assets: {} };
  try {
    index = decodeIndex(await files.readText(INDEX_FILE));
  } catch {
    // None yet, or a broken one: what it named is deleted below.
  }
  const known = new Set([
    INDEX_FILE,
    ...index.versions.flatMap(({ file }) => [`${file}.json`, `${file}.state.json`]),
    ...Object.keys(index.assets),
  ]);
  for (const name of files.list()) if (!known.has(name)) removeFile(files, name);
  return {
    files,
    nextFile: index.nextFile,
    versions: [...index.versions],
    assets: new Map(Object.entries(index.assets)),
  };
}

type Disk = Awaited<ReturnType<typeof openDisk>>;

/**
 * The artifact versions the phone has seen, in its cache directory, which the system may empty at
 * any time. Versions share a file with the same SHA-256; over `maxBytes` the least recently used
 * versions go, with the files only they had.
 */
export function createArtifactDiskCache(
  openFiles: () => Promise<ArtifactCacheFiles> = openCacheDirectory,
  maxBytes = MAX_BYTES,
) {
  let opening: ReturnType<typeof openDisk> | undefined;
  const open = () =>
    (opening ??= openFiles()
      .then(openDisk)
      .catch((cause: unknown) => {
        opening = undefined;
        throw cause;
      }));
  /** Versions change one at a time, so a read sees every write before it. */
  const queue = new SerializedAsyncQueue();
  const inTurn = <Value>(run: (disk: Disk) => Promise<Value>) =>
    queue.run(async () => run(await open()));

  const save = coalescedRun(async () => {
    const { files, nextFile, versions, assets } = await open();
    await files.writeText(
      INDEX_FILE,
      JSON.stringify({ nextFile, versions, assets: Object.fromEntries(assets) }),
    );
  });

  const find = ({ versions }: Disk, key: ArtifactVersionKey) =>
    versions.find(
      ({ environmentId, id, version }) =>
        environmentId === key.environmentId && id === key.id && version === key.version,
    );

  const removeVersions = (disk: Disk, gone: (entry: Entry) => boolean) => {
    for (const { file } of disk.versions.filter(gone))
      for (const name of [`${file}.json`, `${file}.state.json`]) removeFile(disk.files, name);
    disk.versions = disk.versions.filter((entry) => !gone(entry));
    const used = new Set(disk.versions.flatMap(({ hashes }) => hashes));
    for (const hash of disk.assets.keys()) {
      if (used.has(hash)) continue;
      disk.assets.delete(hash);
      removeFile(disk.files, hash);
    }
  };

  const fitBudget = (disk: Disk) => {
    const size = () =>
      disk.versions.reduce((total, entry) => total + entry.bytes + entry.stateBytes, 0) +
      [...disk.assets.values()].reduce((total, bytes) => total + bytes, 0);
    while (disk.versions.length > 0 && size() > maxBytes) {
      const [oldest] = disk.versions;
      removeVersions(disk, (entry) => entry === oldest);
    }
  };

  const isUsed = (disk: Disk, hash: string) =>
    disk.versions.some(({ hashes }) => hashes.includes(hash));

  const writeState = async ({ files }: Disk, file: string, state: string | null) => {
    await files.writeText(`${file}.state.json`, JSON.stringify(state));
    return files.size(`${file}.state.json`);
  };

  const cache: ArtifactCache = {
    readVersion: (key) =>
      inTurn(async (disk) => {
        const entry = find(disk, key);
        if (!entry) return undefined;
        try {
          const [payload, state] = await Promise.all([
            disk.files.readText(`${entry.file}.json`),
            disk.files.readText(`${entry.file}.state.json`),
          ]);
          const version = decodeVersion({ ...JSON.parse(payload), state: JSON.parse(state) });
          disk.versions = [...disk.versions.filter((other) => other !== entry), entry];
          return version;
        } catch {
          removeVersions(disk, (other) => other === entry);
          return undefined;
        } finally {
          void save().catch(nothing);
        }
      }),
    writeVersion: (key, version) =>
      inTurn(async (disk) => {
        const { state, ...payload } = version;
        const earlier = find(disk, key);
        const file = earlier?.file ?? `v${disk.nextFile++}`;
        await disk.files.writeText(`${file}.json`, JSON.stringify(payload));
        const stateBytes = await writeState(disk, file, state);
        const { environmentId, id } = key;
        disk.versions = [
          ...disk.versions.filter((entry) => entry !== earlier),
          {
            environmentId,
            id,
            version: key.version,
            file,
            bytes: disk.files.size(`${file}.json`),
            stateBytes,
            hashes: [...new Set(version.assets.map(({ hash }) => hash))].filter((hash) =>
              SHA256.test(hash),
            ),
          },
        ];
        fitBudget(disk);
        await save();
      }),
    updateState: (key, change) =>
      inTurn(async (disk) => {
        const entry = find(disk, key);
        if (!entry) return;
        try {
          const text = await disk.files.readText(`${entry.file}.state.json`);
          const state = JSON.parse(text) as string | null;
          const next = change(state);
          if (next === state) return;
          const stateBytes = await writeState(disk, entry.file, next);
          disk.versions = disk.versions.map((other) =>
            other === entry ? { ...entry, stateBytes } : other,
          );
        } catch {
          // An old state must not pass for the current one.
          removeVersions(disk, (other) => other === entry);
        }
        await save();
      }),
    readAsset: async (hash) => {
      if (!SHA256.test(hash)) return undefined;
      const disk = await open();
      if (!disk.assets.has(hash)) return undefined;
      try {
        // Every computer's artifacts share these files, so one is only what its hash says it is.
        const [digest, base64] = await Promise.all([
          disk.files.sha256(hash),
          disk.files.readBase64(hash),
        ]);
        if (digest === hash) return base64;
      } catch {
        // The same as a wrong one.
      }
      disk.assets.delete(hash);
      removeFile(disk.files, hash);
      void save().catch(nothing);
      return undefined;
    },
    writeAsset: async (hash, base64) => {
      if (!SHA256.test(hash)) return;
      const disk = await inTurn(async (opened) => opened);
      if (disk.assets.has(hash) || !isUsed(disk, hash)) return;
      try {
        await disk.files.writeBase64(hash, base64);
      } catch (cause) {
        removeFile(disk.files, hash);
        throw cause;
      }
      // Its version may have been removed meanwhile.
      if (!isUsed(disk, hash)) return removeFile(disk.files, hash);
      disk.assets.set(hash, disk.files.size(hash));
      fitBudget(disk);
      await save();
    },
    missingAssets: (key) =>
      inTurn(async (disk) => find(disk, key)?.hashes.filter((hash) => !disk.assets.has(hash))),
  };

  const clear = (gone: (entry: Entry) => boolean) =>
    inTurn(async (disk) => {
      removeVersions(disk, gone);
      await save();
    });
  return {
    ...cache,
    clearEnvironment: (environmentId: EnvironmentId) =>
      clear((entry) => entry.environmentId === environmentId),
    clearAll: () => clear(() => true),
  };
}

export const artifactDiskCache = createArtifactDiskCache();
