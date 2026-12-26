import { assert, it } from "@effect/vitest";
import type { OrchestrationV2ProviderThread } from "@t3tools/contracts/orchestrationV2";

import { shouldPrepareLegacyImportHandoff } from "./Orchestrator.ts";

it("does not hand imported history to an imported native session it already holds", () => {
  const importedSession = {
    nativeThreadRef: { driver: "pi", nativeId: "/sessions/a.jsonl", strength: "strong" },
    lastRunOrdinal: null,
  } as unknown as OrchestrationV2ProviderThread;
  const base = {
    historyOrigin: "v1_import",
    hasCompletedRun: false,
    legacyImportItemCount: 2,
  } as const;
  assert.isFalse(
    shouldPrepareLegacyImportHandoff({ ...base, activeProviderThread: importedSession }),
  );
  // Once a V2 run used the session, upstream's reissue-until-completed applies again.
  assert.isTrue(
    shouldPrepareLegacyImportHandoff({
      ...base,
      activeProviderThread: { ...importedSession, lastRunOrdinal: 1 },
    }),
  );
  assert.isTrue(
    shouldPrepareLegacyImportHandoff({
      ...base,
      activeProviderThread: {
        ...importedSession,
        nativeThreadRef: { driver: "pi", nativeId: "/sessions/a.jsonl", strength: "weak" },
      } as OrchestrationV2ProviderThread,
    }),
  );
});
