// The design round's stand-in for the server: sample artifacts in memory, page state in
// localStorage. The real feature replaces this file with an RPC client and its live updates.
import { useSyncExternalStore } from "react";

import { type Artifact, currentVersion, versionOf } from "../model.ts";
import { FIXTURE_ARTIFACTS, GROWTH, YOU } from "./fixtures.ts";

const STATE_KEY = "artifacts.prototype.state";
const VARIANTS_KEY = "artifacts.prototype.variants";

/** The options the round asks about, set from the capture script. */
export interface Variants {
  readonly nav: "sidebar" | "tasks";
  readonly history: "menu" | "drawer";
  readonly link: "chip" | "card";
  readonly updating: boolean;
}

function read<T>(key: string, fallback: T): T {
  try {
    return { ...fallback, ...(JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<T>) };
  } catch {
    return fallback;
  }
}

export const variants: Variants = read<Variants>(VARIANTS_KEY, {
  nav: "sidebar",
  history: "menu",
  link: "chip",
  updating: false,
});

let artifacts: ReadonlyArray<Artifact> = variants.updating
  ? FIXTURE_ARTIFACTS.map((artifact) =>
      artifact.id === "acquisition-channels" ? { ...artifact, updating: GROWTH } : artifact,
    )
  : FIXTURE_ARTIFACTS;
/** The version each open artifact shows; null follows the latest. */
let shown: ReadonlyMap<string, number | null> = new Map();
const pageStates: Record<string, Record<string, unknown>> = read(STATE_KEY, {});

const listeners = new Set<() => void>();
export const subscribeArtifacts = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const emit = () => {
  for (const listener of listeners) listener();
};
const change = (id: string, next: (artifact: Artifact) => Artifact) => {
  artifacts = artifacts.map((artifact) => (artifact.id === id ? next(artifact) : artifact));
  emit();
};

export const useArtifacts = () => useSyncExternalStore(subscribeArtifacts, () => artifacts);
export const readArtifact = (id: string) => artifacts.find((artifact) => artifact.id === id);
export const useArtifact = (id: string) =>
  useSyncExternalStore(subscribeArtifacts, () => readArtifact(id));
export const useShownVersion = (id: string) =>
  useSyncExternalStore(subscribeArtifacts, () => shown.get(id) ?? null);

export function showVersion(id: string, version: number | null) {
  shown = new Map(shown).set(id, version);
  emit();
}

/** Restoring never rewrites history: the old version comes back as the next one. */
export function restoreVersion(id: string, number: number) {
  change(id, (artifact) => ({
    ...artifact,
    versions: [
      ...artifact.versions,
      {
        ...versionOf(artifact, number),
        number: currentVersion(artifact).number + 1,
        author: YOU,
        summary: `Restored v${number}`,
        createdAt: new Date().toISOString(),
      },
    ],
  }));
  showVersion(id, null);
}

/** The bot whose chat the artifact came from. The real record keeps the source thread's id. */
export const sourceBotId = (artifact: Artifact) =>
  artifact.versions.find((version) => version.author.kind === "bot")?.author.id ?? GROWTH.id;

export const setArchived = (id: string, archived: boolean) =>
  change(id, (artifact) => ({
    ...artifact,
    archivedAt: archived ? new Date().toISOString() : null,
  }));

export const readPageState = (id: string) => pageStates[id];
export function savePageState(id: string, state: Record<string, unknown>) {
  pageStates[id] = state;
  localStorage.setItem(STATE_KEY, JSON.stringify(pageStates));
}
