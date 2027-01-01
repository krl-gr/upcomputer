import { Persistence } from "@t3tools/client-runtime/platform";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { vi } from "vite-plus/test";

import * as EnvironmentOwnedDataCleanup from "../connection/environment-owned-data-cleanup";
import { appAtomRegistry } from "./atom-registry";
import { showStartupShells, startupListSettingsAtom, startupShellsAtom } from "./startup-shells";

/* oxlint-disable t3code/no-mock-soup-in-tests -- The cleanup also clears our saved artifacts, bots and side panels, whose files need Expo. */
vi.mock("../features/artifacts/artifactDiskCache", () => ({
  artifactDiskCache: { clearEnvironment: async () => {} },
}));
vi.mock("../features/bots/savedBotLists", () => ({ savedBotLists: { forget: () => {} } }));
vi.mock("../features/side-panel/sidePanelStore", () => ({ forgetSidePanels: () => {} }));

describe("startup shells", () => {
  it.effect("leave with an environment that is removed before its own shell was read", () =>
    Effect.gen(function* () {
      const [kept, removed] = ["kept", "removed"].map((id) => EnvironmentId.make(id));
      const shell = {
        snapshot: {
          schemaVersion: 1,
          snapshotSequence: 1,
          projects: [],
          threads: [],
          archivedThreads: [],
        },
        configDigest: null,
        settings: {
          hideTaggedThreads: true,
          hiddenThreadTags: [],
          threadGroupsEnabled: false,
          snoozePresets: [],
        },
      };
      showStartupShells(
        new Map([
          [kept!, shell],
          [removed!, shell],
        ]),
      );
      const ids = () => [
        [...appAtomRegistry.get(startupShellsAtom).keys()],
        [...appAtomRegistry.get(startupListSettingsAtom).keys()],
      ];
      expect(ids()).toEqual([
        [kept, removed],
        [kept, removed],
      ]);
      const cleanup = yield* Persistence.EnvironmentOwnedDataCleanup.pipe(
        Effect.provide(EnvironmentOwnedDataCleanup.layer),
      );
      yield* cleanup.clear(removed!);
      expect(ids()).toEqual([[kept], [kept]]);
    }),
  );
});
