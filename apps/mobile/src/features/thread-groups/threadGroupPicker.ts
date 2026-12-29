import {
  orderedPickerThreadGroups,
  searchableThreadGroups,
  threadGroupName,
  threadGroupSearch,
} from "@t3tools/client-runtime/state/thread-groups";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";

import { threadGroupNamed, type ThreadGroupTarget } from "./threadGroupEditMode";

const MAX_RECENT_SHOWN = 3;

/** The group every target is in, or null when they differ or one is in none. */
export function uniformThreadGroupId(threads: ReadonlyArray<ThreadGroupTarget>) {
  const id = threads[0]?.group?.id ?? null;
  return threads.every((thread) => (thread.group?.id ?? null) === id) ? id : null;
}

export interface ThreadGroupPickerSections {
  /** The name the top row creates, or null for a plain "New group…". */
  readonly createName: string | null;
  /** False once the query names an offered group exactly: its row is the way to pick it. */
  readonly showsCreate: boolean;
  readonly recent: ReadonlyArray<ThreadGroup>;
  readonly all: ReadonlyArray<ThreadGroup>;
  readonly canRemove: boolean;
}

/** The picker's rows: the current group and recent ones first, then every other group A to Z. */
export function threadGroupPickerSections(input: {
  readonly groups: ReadonlyArray<ThreadGroup>;
  readonly threads: ReadonlyArray<ThreadGroupTarget>;
  readonly recentGroupIds: ReadonlyArray<string>;
  readonly query: string;
}): ThreadGroupPickerSections {
  const query = input.query.trim();
  const currentId = uniformThreadGroupId(input.threads);
  const ordered = orderedPickerThreadGroups(input.groups, currentId, input.recentGroupIds);
  const canRemove = input.threads.some((thread) => thread.group != null);
  if (query !== "") {
    const matches = threadGroupSearch(query);
    return {
      createName: threadGroupName(query),
      showsCreate: threadGroupNamed(input.groups, query) === undefined,
      recent: [],
      all: searchableThreadGroups(ordered)
        .filter(matches)
        .map(({ group }) => group),
      canRemove,
    };
  }
  const recentIds = new Set(input.recentGroupIds);
  const firstOther = ordered.findIndex(
    (group, index) =>
      group.id !== currentId &&
      (!recentIds.has(group.id) ||
        index >= MAX_RECENT_SHOWN + (ordered[0]?.id === currentId ? 1 : 0)),
  );
  const split = firstOther < 0 ? ordered.length : firstOther;
  return {
    createName: null,
    showsCreate: true,
    recent: ordered.slice(0, split),
    all: ordered.slice(split),
    canRemove,
  };
}

/** Members per group among the threads that are not archived. */
export function threadGroupMemberCounts(
  threads: ReadonlyArray<{
    readonly group?: ThreadGroup | null | undefined;
    readonly archivedAt: string | null;
  }>,
) {
  const counts = new Map<string, number>();
  for (const { group, archivedAt } of threads)
    if (group && archivedAt === null) counts.set(group.id, (counts.get(group.id) ?? 0) + 1);
  return counts;
}
