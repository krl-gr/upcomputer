import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { pickDefaultGroupIcon, threadGroupName } from "@t3tools/client-runtime/state/thread-groups";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";

export type ThreadGroupTarget = Pick<EnvironmentThreadShell, "environmentId" | "id" | "group">;

/** Only what a move needs, so route params stay small and plain. */
export function threadGroupTargets(
  threads: ReadonlyArray<ThreadGroupTarget>,
): ReadonlyArray<ThreadGroupTarget> {
  return threads.map(({ environmentId, id, group }) => ({
    environmentId,
    id,
    ...(group ? { group } : {}),
  }));
}

export type ThreadGroupCreateParams = {
  readonly mode: "create";
  readonly initialName?: string;
  /** Threads that move into the new group, as they were when the person chose them. */
  readonly targetThreads?: ReadonlyArray<ThreadGroupTarget>;
  /** A group exists only through its threads, so an empty one opens the composer with it. */
  readonly openComposerOnCreate?: boolean;
  /** The picker under this sheet closes with it. */
  readonly fromPicker?: boolean;
};

/** An existing group to edit, or how to create one. */
export type ThreadGroupEditParams = ThreadGroup | ThreadGroupCreateParams;

export function isThreadGroupCreate(
  params: ThreadGroupEditParams,
): params is ThreadGroupCreateParams {
  return "mode" in params;
}

export function newThreadGroup(
  id: string,
  name: string,
  listed: ReadonlyArray<ThreadGroup>,
): ThreadGroup {
  return { id, name, icon: pickDefaultGroupIcon(name, listed) };
}

/** The offered group a typed name already belongs to, ignoring case. */
export function threadGroupNamed(groups: ReadonlyArray<ThreadGroup>, raw: string) {
  const name = threadGroupName(raw)?.toLowerCase();
  return name === undefined ? undefined : groups.find((group) => group.name.toLowerCase() === name);
}
