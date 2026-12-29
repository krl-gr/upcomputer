import { useAtomValue } from "@effect/atom-react";
import { StackActions, useNavigation } from "@react-navigation/native";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import type { SidebarRowLayout } from "@t3tools/client-runtime/thread-row-layout";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { useGT, useMessages } from "gt-react-native";
import { View } from "react-native";

import { EmptyState } from "../../components/ui/EmptyState";
import { useNowMinuteMs } from "../../lib/clock";
import { scopedProjectKey } from "../../lib/scopedEntities";
import { useProjects, useServerConfigs } from "../../state/entities";
import { threadListEnvironmentsAtom } from "../../state/presentation";
import { useThreadPr } from "../../state/use-thread-pr";
import { useWorkspaceState } from "../../state/workspace";
import { SidebarThreadRowSurface } from "../home/sidebar/SidebarThreadRow";
import { sidebarRowLayoutHasItem } from "../home/sidebar/sidebarRowLayout";
import { startOpeningDetail } from "../layout/workspace/useSelectWorkspaceDetail";
import { useThreadRunCounts } from "../tasks/ThreadRunCounts";
import {
  useThreadRowProviderInstanceResolver,
  type ThreadRowProviderInstance,
} from "../threads/thread-provider-instance";
import { useThreadRowLayout } from "../threads/thread-row-layout";

/** The group's threads as the Chats list draws them. A tap opens one over this page. */
export function GroupHubThreads(props: {
  readonly members: ReadonlyArray<EnvironmentThreadShell>;
}) {
  const gt = useGT();
  const rowLayout = useThreadRowLayout();
  const projects = useProjects();
  const { providersByEnvironmentId } = useAtomValue(threadListEnvironmentsAtom);
  const resolveProvider = useThreadRowProviderInstanceResolver(providersByEnvironmentId);
  if (props.members.length === 0)
    return (
      <EmptyState
        variant="plain"
        title={gt`No threads in this group`}
        detail={gt`Threads you add to the group show up here.`}
      />
    );
  const projectByKey = new Map(
    projects.map((project) => [scopedProjectKey(project.environmentId, project.id), project]),
  );
  return (
    <View>
      {props.members.map((thread) => (
        <GroupHubThreadRow
          key={`${thread.environmentId}:${thread.id}`}
          thread={thread}
          projectByKey={projectByKey}
          rowLayout={rowLayout}
          providerInstance={resolveProvider(thread)}
        />
      ))}
    </View>
  );
}

function GroupHubThreadRow(props: {
  readonly thread: EnvironmentThreadShell;
  readonly projectByKey: ReadonlyMap<string, EnvironmentProject>;
  readonly rowLayout: SidebarRowLayout;
  readonly providerInstance: ThreadRowProviderInstance | null;
}) {
  const m = useMessages();
  const navigation = useNavigation();
  const { thread } = props;
  const now = useNowMinuteMs();
  const { environments } = useWorkspaceState();
  const listEnvironments = useAtomValue(threadListEnvironmentsAtom);
  const serverConfigs = useServerConfigs();
  const runCounts = useThreadRunCounts(thread.environmentId, thread.id);
  const pr = useThreadPr(sidebarRowLayoutHasItem(props.rowLayout, "pullRequest") ? thread : null);
  const project =
    props.projectByKey.get(scopedProjectKey(thread.environmentId, thread.projectId)) ?? null;
  return (
    <SidebarThreadRowSurface
      thread={thread}
      project={project}
      projectDisplayName={project?.title ?? null}
      projectByKey={props.projectByKey}
      scratchWorkspaceRoot={serverConfigs.get(thread.environmentId)?.scratchWorkspaceRoot}
      rowLayout={props.rowLayout}
      timeLabel={formatCompactRelativeTime(thread.latestUserMessageAt ?? thread.updatedAt, m, now)}
      runCounts={runCounts}
      snoozed={false}
      projectFiltered={false}
      selected={false}
      providers={listEnvironments.providersByEnvironmentId.get(thread.environmentId)}
      providerInstance={props.providerInstance}
      environmentLabel={
        environments.length > 1
          ? (environments.find(({ environmentId }) => environmentId === thread.environmentId)
              ?.environmentLabel ?? null)
          : null
      }
      environmentMachine={listEnvironments.machineByEnvironmentId.get(thread.environmentId)}
      pr={pr}
      track="thread_group.thread"
      onPress={() => {
        const params = {
          environmentId: String(thread.environmentId),
          threadId: String(thread.id),
        };
        startOpeningDetail({ name: "Thread", params });
        navigation.dispatch(StackActions.push("Thread", params));
      }}
    />
  );
}
