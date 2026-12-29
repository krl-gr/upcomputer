import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import type { TasksEnvironmentAccess } from "@t3tools/tasks-client/environmentAccess";
import { threadRunCountsStore } from "@t3tools/tasks-client/state/threadRunCounts";
import type { TaskRunCount } from "@t3tools/tasks-contracts/v1";

import { aggregateGroupRunCounts } from "../home/sidebar/threadGroupUpcomputer";

const NO_COUNTS: readonly TaskRunCount[] = [];

/** One snapshot over the members' run counts, which their machines' stores keep current. */
export function createGroupRunCountsSource(
  options: Pick<TasksEnvironmentAccess, "readAccess" | "readClient" | "subscribe">,
  threadKeys: readonly string[],
) {
  const members = threadKeys.flatMap((key) => {
    const ref = parseScopedThreadKey(key);
    return ref ? [{ key, ...ref }] : [];
  });
  const readable = () =>
    members.filter(({ environmentId }) => options.readAccess(environmentId).canReadTasks);
  const storeOf = (member: (typeof members)[number]) =>
    threadRunCountsStore(options.readClient(member.environmentId));
  let snapshot = NO_COUNTS;
  let snapshotKey = "[]";
  return {
    read: () => {
      const next = aggregateGroupRunCounts(
        threadKeys,
        new Map(readable().map((member) => [member.key, storeOf(member).get(member.threadId)])),
      );
      const key = JSON.stringify(next);
      if (key !== snapshotKey) {
        snapshot = next;
        snapshotKey = key;
      }
      return snapshot;
    },
    subscribe: (listener: () => void) => {
      const stops = new Map<string, () => void>();
      // A store tells apart its listeners by identity, so a member that stays keeps its one
      // subscription: starting and stopping it again would end both.
      const follow = () => {
        const followed = new Map(readable().map((member) => [member.key, member]));
        let changed = false;
        for (const [key, member] of followed) {
          if (stops.has(key)) continue;
          stops.set(key, storeOf(member).subscribe(member.threadId, listener));
          changed = true;
        }
        for (const [key, stop] of stops) {
          if (followed.has(key)) continue;
          stop();
          stops.delete(key);
          changed = true;
        }
        if (changed) listener();
      };
      const stopAccess = options.subscribe(follow);
      follow();
      return () => {
        stopAccess();
        for (const stop of stops.values()) stop();
        stops.clear();
      };
    },
  };
}
