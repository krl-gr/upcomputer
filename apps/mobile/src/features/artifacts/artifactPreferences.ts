import {
  ArtifactFilters,
  ArtifactListView,
  DEFAULT_ARTIFACT_FILTERS,
} from "@t3tools/tasks-client/artifacts/artifactLists";
import * as Schema from "effect/Schema";
import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";

/** What the Artifacts list remembers on this phone. */
const ArtifactPreferences = Schema.Struct({ view: ArtifactListView, filters: ArtifactFilters });
type ArtifactPreferences = typeof ArtifactPreferences.Type;

const DEFAULTS: ArtifactPreferences = { view: "grid", filters: DEFAULT_ARTIFACT_FILTERS };

const decode = Schema.decodeUnknownOption(Schema.fromJsonString(ArtifactPreferences));

/** The stored preferences, or the defaults when there are none or they are unreadable. */
export function decodeArtifactPreferences(raw: string | null): ArtifactPreferences {
  const decoded = decode(raw);
  return decoded._tag === "Some" ? decoded.value : DEFAULTS;
}

const STORAGE_KEY = "upcomputer.artifacts.v1";
const listeners = new Set<() => void>();
let current: ArtifactPreferences | null = null;

function read(): ArtifactPreferences {
  if (current === null) {
    try {
      current = decodeArtifactPreferences(SecureStore.getItem(STORAGE_KEY));
    } catch {
      current = DEFAULTS;
    }
  }
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function updateArtifactPreferences(patch: Partial<ArtifactPreferences>) {
  current = { ...read(), ...patch };
  for (const listener of listeners) listener();
  void SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(current)).catch(() => undefined);
}

export function useArtifactPreferences(): ArtifactPreferences {
  return useSyncExternalStore(subscribe, read, read);
}
