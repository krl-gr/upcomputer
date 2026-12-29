import { useAtomValue } from "@effect/atom-react";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedArtifact } from "@t3tools/tasks-client/artifacts/artifactLists";
import { ARTIFACT_LIST_LIMIT } from "@t3tools/tasks-contracts/v1";
import { useGT, useMessages } from "gt-react-native";
import { useMemo, useSyncExternalStore } from "react";
import { Pressable, View } from "react-native";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppText as Text } from "../../components/ui/AppText";
import { EmptyState } from "../../components/ui/EmptyState";
import { UpIcon } from "../../components/up-icons/UpIcon";
import { useNowMinuteMs } from "../../lib/clock";
import { connectedEnvironmentIdsAtom } from "../../state/presentation";
import { artifactKindIcon } from "../artifacts/ArtifactAuthor";
import { artifactStore } from "../artifacts/artifactData";
import { useOpenArtifact } from "../artifacts/openArtifact";
import { readTasksAccess, subscribeTasksAccess } from "../tasks/tasksRpc";
import { createGroupArtifactsSource, readableGroupMachines } from "./groupArtifactsSource";

const ARTIFACT_LISTS: Parameters<typeof createGroupArtifactsSource>[0] = {
  store: artifactStore,
  readAccess: readTasksAccess,
  subscribeAccess: subscribeTasksAccess,
};

/** The members' artifacts on the computers that can be read, live. */
function useGroupArtifacts(
  members: ReadonlyMap<EnvironmentId, ReadonlySet<ThreadId>>,
  reachable: ReadonlyArray<EnvironmentId>,
) {
  // By value: the members are read again on every change to a thread.
  const signature = JSON.stringify(
    reachable.map((environmentId) => [environmentId, [...(members.get(environmentId) ?? [])]]),
  );
  const source = useMemo(
    () =>
      createGroupArtifactsSource(
        ARTIFACT_LISTS,
        new Map(
          (JSON.parse(signature) as Array<[EnvironmentId, ThreadId[]]>).map(
            ([environmentId, threadIds]) => [environmentId, new Set(threadIds)],
          ),
        ),
      ),
    [signature],
  );
  const list = useSyncExternalStore(source.subscribe, source.read, source.read);
  return { ...list, retry: source.retry };
}

/** What the group's threads made, last changed first. */
export function GroupHubArtifacts(props: {
  readonly members: ReadonlyMap<EnvironmentId, ReadonlySet<ThreadId>>;
}) {
  const gt = useGT();
  const openArtifact = useOpenArtifact(null);
  const connected = useAtomValue(connectedEnvironmentIdsAtom);
  const reachable = readableGroupMachines(artifactStore, props.members, connected);
  const { artifacts, retry, ...list } = useGroupArtifacts(props.members, reachable);

  const failure = (
    <EmptyState
      variant="plain"
      title={gt`Artifacts didn't load`}
      detail=""
      actionLabel={gt`Retry`}
      onAction={retry}
    />
  );
  if (artifacts.length === 0) {
    if (props.members.size > 0 && reachable.length === 0)
      return (
        <EmptyState
          variant="plain"
          title={gt`Computer offline`}
          detail={gt`Reconnect to load its artifacts.`}
        />
      );
    if (list.failed) return failure;
    if (list.unsupported)
      return (
        <EmptyState
          variant="plain"
          title={gt`Artifacts unavailable`}
          detail={gt`Update this computer's Up.computer to see its artifacts here.`}
        />
      );
    if (!list.loaded && reachable.length > 0)
      return (
        <View className="items-center py-12">
          <AppActivityIndicator
            colorClassName="accent-icon"
            accessibilityLabel={gt`Loading artifacts`}
          />
        </View>
      );
    return (
      <EmptyState
        variant="plain"
        title={gt`No artifacts yet`}
        detail={gt`Artifacts these threads make show up here.`}
      />
    );
  }
  return (
    <View>
      {artifacts.map((artifact) => (
        <GroupArtifactRow
          key={`${artifact.environmentId}:${artifact.id}`}
          artifact={artifact}
          onOpen={() =>
            openArtifact({ environmentId: artifact.environmentId, id: artifact.id, version: null })
          }
        />
      ))}
      {list.truncated ? (
        <Text textRole="footnote" className="px-5 py-3 text-foreground-muted">
          {gt`Only the newest ${{ limit: ARTIFACT_LIST_LIMIT }} artifacts of each thread are shown.`}
        </Text>
      ) : null}
      {list.failed ? failure : null}
    </View>
  );
}

function GroupArtifactRow(props: {
  readonly artifact: ScopedArtifact;
  readonly onOpen: () => void;
}) {
  const m = useMessages();
  const { artifact } = props;
  const time = formatCompactRelativeTime(artifact.lastChange.createdAt, m, useNowMinuteMs());
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${artifact.title}, ${time}`}
      onPress={props.onOpen}
      className="mx-2 min-h-12 flex-row items-center gap-3 rounded-xl px-3 py-2.5 active:bg-foreground/5"
    >
      <UpIcon
        name={artifactKindIcon(artifact.kind)}
        size={19}
        tintColorClassName="accent-icon-muted"
      />
      <Text className="min-w-0 flex-1 text-base text-foreground" numberOfLines={1}>
        {artifact.title}
      </Text>
      <Text className="shrink-0 text-base tabular-nums text-foreground-tertiary">{time}</Text>
    </Pressable>
  );
}
