import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { Artifact } from "@t3tools/tasks-contracts/v1";

import type { TasksWebAccess } from "../rpc/index.ts";
import { artifactKey, type ArtifactRef } from "./artifactKeys.ts";
import type { ScopedArtifact } from "./artifactLists.ts";
import type { createArtifactStore } from "./artifactStore.ts";

export interface FoundArtifact {
  /** Its environment is the one that has it, which may not be the one asked about. */
  readonly artifact: ScopedArtifact | undefined;
  /** No connected environment has it. */
  readonly missing: boolean;
  readonly failed: boolean;
}

const LOOKING: FoundArtifact = { artifact: undefined, missing: false, failed: false };
const MISSING: FoundArtifact = { ...LOOKING, missing: true };
const FAILED: FoundArtifact = { ...LOOKING, failed: true };

/**
 * One artifact as a store, live while something listens. A link may name no computer, so an
 * environment that answers that it has no such artifact is not the end: the other connected ones
 * are asked then, and only then.
 */
export function createArtifactSource(
  options: {
    readonly store: ReturnType<typeof createArtifactStore>;
    readonly readAccess: (environmentId: EnvironmentId) => TasksWebAccess;
    readonly subscribeAccess: (listener: () => void) => () => void;
    readonly readConnected: () => ReadonlyArray<EnvironmentId>;
    readonly subscribeConnected: (listener: () => void) => () => void;
  },
  { environmentId: own, id }: ArtifactRef,
) {
  const { store, readAccess, readConnected } = options;
  /** Where it was found. It stays on screen while that computer is away for a moment. */
  let place = own;
  let last = LOOKING;
  let lastArtifact: Artifact | undefined;

  const listed = (environmentId: EnvironmentId) =>
    store.readList(environmentId).artifacts.find((artifact) => artifact.id === id);

  const at = (environmentId: EnvironmentId) => {
    const list = store.readList(environmentId);
    const single = store.singles.read({ environmentId, id });
    const artifact = listed(environmentId) ?? single.value?.artifact ?? undefined;
    const { availability } = readAccess(environmentId);
    const unsupported = list.unsupported || availability === "unavailable";
    const missing = !artifact && (unsupported || single.value?.artifact === null);
    const failed =
      single.failed || availability === "failed" || (environmentId === own && list.failed);
    return { environmentId, artifact, missing, failed: !artifact && !missing && failed };
  };

  const others = () =>
    [...new Set([place, ...readConnected()])].filter((environmentId) => environmentId !== own);

  const resolve = () => {
    const answer = at(own);
    if (!answer.missing) return answer;
    const answers = others().map(at);
    return (
      answers.find(({ artifact }) => artifact) ??
      answers.find(({ missing, failed }) => !missing && !failed) ??
      answers.find(({ failed }) => failed) ??
      answer
    );
  };

  return {
    read: (): FoundArtifact => {
      const { environmentId, artifact, missing, failed } = resolve();
      if (!artifact) return missing ? MISSING : failed ? FAILED : LOOKING;
      if (artifact !== lastArtifact || last.artifact?.environmentId !== environmentId) {
        last = { ...LOOKING, artifact: { ...artifact, environmentId } };
        lastArtifact = artifact;
      }
      return last;
    },
    subscribe: (listener: () => void) => {
      const running = new Map<string, () => void>();
      /** Asks what the answer depends on by now, and stops asking for the rest. */
      const follow = () => {
        const wanted = new Map<string, () => () => void>();
        const wantList = (environmentId: EnvironmentId) => {
          if (readAccess(environmentId).canReadTasks)
            wanted.set(`list ${environmentId}`, () => store.subscribeList(environmentId, follow));
        };
        const wantSingle = (environmentId: EnvironmentId) => {
          if (!readAccess(environmentId).canReadTasks) return;
          if (store.readList(environmentId).unsupported || listed(environmentId)) return;
          const key = { environmentId, id };
          wanted.set(artifactKey(key), () => store.singles.subscribe(key, follow));
        };
        wantList(own);
        // The list may not hold it yet, or not at all past its limit, or it did not load.
        const { loaded, failed } = store.readList(own);
        if (loaded || failed) wantSingle(own);
        if (at(own).missing) {
          const found = resolve();
          if (found.artifact) {
            place = found.environmentId;
            wantList(place);
            wantSingle(place);
          } else others().forEach(wantSingle);
        }
        for (const [name, stop] of running) {
          if (wanted.has(name)) continue;
          running.delete(name);
          stop();
        }
        for (const [name, start] of wanted) if (!running.has(name)) running.set(name, start());
        listener();
      };
      const stops = [options.subscribeAccess(follow), options.subscribeConnected(follow)];
      follow();
      return () => {
        for (const stop of [...stops, ...running.values()]) stop();
      };
    },
    retry: () => {
      store.retryList(own);
      for (const environmentId of [own, ...others()]) store.singles.retry({ environmentId, id });
    },
  };
}
