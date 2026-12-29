import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { threadGroupEditTargets } from "@t3tools/client-runtime/state/thread-groups";

import { scopedThreadKey } from "../../lib/scopedEntities";
import { threadCanArchive } from "../home/threadArchive";

const threadKey = (thread: Pick<EnvironmentThreadShell, "environmentId" | "id">) =>
  scopedThreadKey(thread.environmentId, thread.id);

/** Which of a heading's threads can be archived. `readThreads` gives the threads as they are now. */
export function planGroupArchive(
  heading: { readonly group: { readonly id: string }; readonly threadKeys: readonly string[] },
  readThreads: () => ReadonlyArray<EnvironmentThreadShell>,
) {
  const members = (threadKeys: ReadonlySet<string>) =>
    threadGroupEditTargets(readThreads(), heading.group.id).filter((thread) =>
      threadKeys.has(threadKey(thread)),
    );
  const canArchive = (thread: EnvironmentThreadShell) => threadCanArchive(thread.runtime);
  const listed = members(new Set(heading.threadKeys));
  const ready = listed.filter(canArchive);
  return {
    ready,
    running: listed.filter((thread) => !canArchive(thread)),
    /** Read again on confirming: threads can move or start running while the question is open. */
    readStillReady: () => members(new Set(ready.map(threadKey))).filter(canArchive),
  };
}
