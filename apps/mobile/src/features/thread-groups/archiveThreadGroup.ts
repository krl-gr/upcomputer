import { type M, msg, part, plural } from "gt-react-native";

import * as Dialog from "../../components/ui/Dialog";
import { appAtomRegistry } from "../../state/atom-registry";
import { environmentThreadShells } from "../../state/threads";
import type { BulkThreadListHandlers } from "../threads/ThreadListSelectionBar";
import { planGroupArchive } from "./groupArchivePlan";

/** Archives a heading's threads. It asks first only when one is running, which stays listed. */
export function archiveThreadGroup(
  heading: {
    readonly group: { readonly id: string; readonly name: string };
    readonly threadKeys: readonly string[];
  },
  actions: Pick<BulkThreadListHandlers, "archiveThreads">,
  m: M,
) {
  const { ready, running, readStillReady } = planGroupArchive(heading, () =>
    appAtomRegistry.get(environmentThreadShells.threadShellsAtom),
  );
  const { name } = heading.group;
  if (running.length === 0) {
    if (ready.length > 0) void actions.archiveThreads(ready);
    return;
  }
  if (ready.length === 0) {
    Dialog.alert(
      m(msg`Could not archive ${{ name }}`),
      m(msg("Its threads are still running. Archive the group when they finish.")),
    );
    return;
  }
  const count = running.length;
  Dialog.confirm({
    title: m(msg`Archive ${{ name }}?`),
    message: m(
      msg`${plural(
        { count },
        {
          one: part`${{ count }} thread is still running and stays in the list.`,
          other: part`${{ count }} threads are still running and stay in the list.`,
        },
      )}`,
    ),
    confirmText: m(msg({ context: "verb, thread action" })`Archive`),
    onConfirm: () => {
      const threads = readStillReady();
      if (threads.length > 0) void actions.archiveThreads(threads);
    },
  });
}
