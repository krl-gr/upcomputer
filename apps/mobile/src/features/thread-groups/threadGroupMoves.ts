import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import * as Cause from "effect/Cause";
import { getMessages, msg, part, plural } from "gt-react-native";

import * as Dialog from "../../components/ui/Dialog";
import { appAtomRegistry } from "../../state/atom-registry";
import { connectedEnvironmentIdsAtom } from "../../state/presentation";
import { threadRowPermissionsAtom } from "../../state/thread-row-permissions-atom";
import { environmentThreadShells, threadEnvironment } from "../../state/threads";
import { recordRecentThreadGroup } from "./recentThreadGroups";
import {
  groupableThreadKey,
  makeThreadGroupMoveRunner,
  planThreadGroupMoves,
  retryableMoves,
  type FailedThreadGroupMove,
  type GroupableThread,
  type ThreadGroupMove,
} from "./threadGroupMoveRunner";

function liveThreadsByKey() {
  return new Map(
    appAtomRegistry
      .get(environmentThreadShells.threadShellsAtom)
      .map((thread) => [groupableThreadKey(thread), thread] as const),
  );
}

async function writeMove(move: ThreadGroupMove): Promise<FailedThreadGroupMove | null> {
  const { environmentId, id } = move.thread;
  if (!appAtomRegistry.get(connectedEnvironmentIdsAtom).includes(environmentId))
    return { move, reason: "offline", error: null };
  if (!appAtomRegistry.get(threadRowPermissionsAtom).get(environmentId)?.canGroupThreads)
    return { move, reason: "denied", error: null };
  const result = await runAtomCommand(
    appAtomRegistry,
    threadEnvironment.setGroup,
    {
      environmentId,
      input: { threadId: id, group: move.group, expectedGroup: move.expectedGroup },
    },
    { reportFailure: false },
  );
  return result._tag === "Failure"
    ? { move, reason: "failed", error: Cause.squash(result.cause) }
    : null;
}

async function reportFailures(
  failed: ReadonlyArray<FailedThreadGroupMove>,
  total: number,
  retry: (moves: ReadonlyArray<ThreadGroupMove>) => Promise<number>,
) {
  const m = await getMessages();
  const canRetry = retryableMoves(failed, liveThreadsByKey()).length > 0;
  const count = failed.length;
  const first = failed.find(({ reason }) => reason === "failed") ?? failed[0]!;
  const message =
    first.reason === "offline"
      ? m(msg("Their computer is offline. Connect it and try again."))
      : first.reason === "denied"
        ? m(msg("This connection cannot change threads."))
        : ((first.error instanceof Error ? errorDisplayMessage(first.error, m) : null) ??
          m(msg("Check the connection and try again.")));
  Dialog.alert(
    total === 1
      ? m(msg("Could not update group"))
      : m(
          msg`${plural(
            { count },
            {
              one: part`${{ count }} thread could not be updated`,
              other: part`${{ count }} threads could not be updated`,
            },
          )}`,
        ),
    message,
    [
      { text: canRetry ? m(msg("Cancel")) : m(msg("OK")), style: "cancel" },
      ...(canRetry
        ? [
            {
              text: m(msg("Try again")),
              onPress: () => void retry(retryableMoves(failed, liveThreadsByKey())),
            },
          ]
        : []),
    ],
  );
}

const runMoves = makeThreadGroupMoveRunner({
  write: writeMove,
  report: (failed, total, retry) => void reportFailures(failed, total, retry),
});

/**
 * Moves threads into a group, as they were when the person chose them, so a move synced from
 * another device in between is refused and not overwritten.
 */
export function moveThreadsToGroup(threads: ReadonlyArray<GroupableThread>, group: ThreadGroup) {
  recordRecentThreadGroup(group.id);
  return runMoves(planThreadGroupMoves(threads, group));
}

/** Takes threads out of their groups and offers to put them back for five seconds. */
export function removeThreadsFromGroup(threads: ReadonlyArray<GroupableThread>) {
  return runMoves(planThreadGroupMoves(threads, null), { offerUndo: true });
}

/** Writes renamed or restyled copies of a group to its threads. */
export function updateThreadGroups(
  changes: ReadonlyArray<{ readonly thread: GroupableThread; readonly group: ThreadGroup }>,
) {
  return runMoves(
    changes.map(({ thread, group }) => ({ thread, group, expectedGroup: thread.group ?? null })),
  );
}
