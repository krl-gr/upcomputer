import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import * as ThreadUndo from "@t3tools/client-runtime/state/thread-undo";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";

import { scopedThreadKey } from "../../lib/scopedEntities";
import { showThreadUndoNotice } from "../home/thread-undo-notice";

export type GroupableThread = Pick<EnvironmentThreadShell, "environmentId" | "id" | "group">;

export interface ThreadGroupMove {
  readonly thread: GroupableThread;
  readonly group: ThreadGroup | null;
  /** The write is refused when the thread is in another group by the time it lands. */
  readonly expectedGroup: ThreadGroup | null;
}

export type FailedThreadGroupMove = {
  readonly move: ThreadGroupMove;
  readonly reason: "offline" | "denied" | "failed";
  readonly error: unknown;
};

export const groupableThreadKey = (thread: GroupableThread) =>
  scopedThreadKey(thread.environmentId, thread.id);

/** As the server compares `expectedGroup`: a renamed group is another one, a restyled one is not. */
const sameGroup = (left: ThreadGroup | null | undefined, right: ThreadGroup | null | undefined) =>
  left?.id === right?.id && left?.name === right?.name;

/** Failed moves worth sending again: a thread that has changed group since keeps its new group. */
export function retryableMoves(
  failed: ReadonlyArray<{ readonly move: ThreadGroupMove }>,
  live: ReadonlyMap<string, GroupableThread>,
): ThreadGroupMove[] {
  return failed.flatMap(({ move }) => {
    const thread = live.get(groupableThreadKey(move.thread));
    return thread && sameGroup(thread.group, move.expectedGroup) ? [move] : [];
  });
}

/** The writes a move needs: threads already in the target group, or in none, are left alone. */
export function planThreadGroupMoves(
  threads: ReadonlyArray<GroupableThread>,
  group: ThreadGroup | null,
): ThreadGroupMove[] {
  return threads.flatMap((thread) => {
    const expectedGroup = thread.group ?? null;
    return (expectedGroup?.id ?? null) === (group?.id ?? null)
      ? []
      : [{ thread, group, expectedGroup }];
  });
}

type RunMoves = (
  moves: ReadonlyArray<ThreadGroupMove>,
  options?: { readonly offerUndo?: boolean },
) => Promise<number>;

interface ClaimedMove {
  readonly move: ThreadGroupMove;
  readonly claim: ReturnType<typeof ThreadUndo.begin>;
}

/** Offers one undo for the removals that landed. A newer move, here or elsewhere, wins over it. */
function offerRemovalUndo(
  entries: ReadonlyArray<ClaimedMove>,
  sequence: number,
  runMoves: RunMoves,
) {
  let active = entries;
  showThreadUndoNotice({
    action: "Ungrouped",
    count: entries.length,
    sequence,
    claim: {
      isCurrent: () => entries.some(({ claim }) => claim.isCurrent()),
      finish: () => {
        active = entries.filter(({ claim }) => claim.isCurrent());
        for (const { claim } of entries) claim.finish();
      },
    },
    undo: async () => {
      await runMoves(
        active.map(({ move }) => ({
          thread: move.thread,
          group: move.expectedGroup,
          expectedGroup: null,
        })),
      );
    },
  });
}

/** Sends the moves, each to its own machine, and returns how many landed. */
export function makeThreadGroupMoveRunner(io: {
  readonly write: (move: ThreadGroupMove) => Promise<FailedThreadGroupMove | null>;
  readonly report: (
    failed: ReadonlyArray<FailedThreadGroupMove>,
    total: number,
    retry: (moves: ReadonlyArray<ThreadGroupMove>) => Promise<number>,
  ) => void;
}): RunMoves {
  const runMoves: RunMoves = async (moves, options = {}) => {
    if (moves.length === 0) return 0;
    const sequence = ThreadUndo.nextSequence();
    // Claimed before the writes: a batch that answers late must not take a thread back from a
    // newer move, which may already offer its own undo.
    const claims = moves.map(({ thread }) => ThreadUndo.begin("group", groupableThreadKey(thread)));
    const results = await Promise.all(moves.map(io.write));
    const failed = results.filter((result) => result !== null);
    const landed = moves.filter((_, index) => results[index] === null);
    const undoable: ClaimedMove[] = [];
    for (const [index, claim] of claims.entries()) {
      if (options.offerUndo && results[index] === null && claim.isCurrent())
        undoable.push({ move: moves[index]!, claim });
      else claim.finish();
    }
    if (undoable.length > 0) offerRemovalUndo(undoable, sequence, runMoves);
    if (failed.length > 0) io.report(failed, moves.length, (retried) => runMoves(retried, options));
    return landed.length;
  };
  return runMoves;
}
