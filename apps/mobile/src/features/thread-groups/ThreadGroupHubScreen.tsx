import { useAtomValue } from "@effect/atom-react";
import { StackActions, useNavigation, type StaticScreenProps } from "@react-navigation/native";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  currentThreadGroup,
  threadGroupPullRequestCount,
  type ThreadGroupDestination,
} from "@t3tools/client-runtime/state/thread-groups";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { useGT, useMessages } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppBar } from "../../components/ui/AppBar";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { ScreenScrollView } from "../../components/ui/ScreenScrollView";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { cn } from "../../lib/cn";
import { scopedThreadKey } from "../../lib/scopedEntities";
import { uuidv4 } from "../../lib/uuid";
import { threadRowPermissionsAtom } from "../../state/thread-row-permissions-atom";
import { environmentThreadShells } from "../../state/threads";
import { useWorkspaceBackNavigation } from "../layout/workspace/useAndroidWorkspaceNavigation";
import { PullRequestGlyph } from "../pull-requests/pullRequestGlyphs";
import { taskRunCounts } from "../tasks/taskPresentation";
import { ThreadGroupIcon } from "../threads/ThreadGroupEditSheet";
import { GroupHubArtifacts } from "./GroupHubArtifacts";
import { groupHubMembers, memberIdsByEnvironment } from "./groupHubData";
import { GroupHubTasks } from "./GroupHubTasks";
import { GroupHubThreads } from "./GroupHubThreads";
import { useThreadGroupRunCounts } from "./threadGroupRunCounts";
import { useThreadGroupDestinations } from "./useThreadGroupDestinations";

export type ThreadGroupHubParams = {
  /** The group as it was when opened; its live name and icon replace it while it has threads. */
  readonly group: ThreadGroup;
};

type HubTab = "threads" | "tasks" | "artifacts";

/** One page for a thread group: its threads, and the tasks and artifacts they made. */
export function ThreadGroupHubScreen({ route }: StaticScreenProps<ThreadGroupHubParams>) {
  const gt = useGT();
  const navigation = useNavigation();
  const goBack = useWorkspaceBackNavigation();
  const [tab, setTab] = useState<HubTab>("threads");
  const threads = useAtomValue(environmentThreadShells.threadShellsAtom);
  const permissions = useAtomValue(threadRowPermissionsAtom);
  const group = currentThreadGroup(threads, route.params.group.id) ?? route.params.group;
  const members = groupHubMembers(threads, group.id);
  const memberIds = memberIdsByEnvironment(members);
  const destinations = useThreadGroupDestinations(threads)(group.id);
  const canEdit =
    members.length > 0 &&
    [...memberIds.keys()].every((id) => permissions.get(id)?.canGroupThreads === true);

  const newThread = ({ projectRef, projectLabel }: ThreadGroupDestination) =>
    navigation.dispatch(
      StackActions.push("Thread", {
        draft: {
          requestId: uuidv4(),
          environmentId: String(projectRef.environmentId),
          projectId: String(projectRef.projectId),
          title: projectLabel,
          group,
        },
      }),
    );
  const newThreadLabel = gt`New thread in group`;
  const onlyDestination = destinations.length > 1 ? undefined : destinations[0];

  return (
    <View className="flex-1 bg-screen">
      <AppBar
        title={group.name}
        {...(group.icon
          ? {
              titlePill: {
                icon: <ThreadGroupIcon icon={group.icon} size={20} />,
                label: group.name,
              },
            }
          : {})}
        onBack={goBack}
        actions={[
          {
            accessibilityLabel: gt`Edit group`,
            icon: "pencil",
            disabled: !canEdit,
            onPress: () => navigation.navigate("ThreadGroupEdit", group),
          },
          ...(destinations.length > 1
            ? []
            : [
                {
                  accessibilityLabel: newThreadLabel,
                  icon: "square.and.pencil" as const,
                  disabled: onlyDestination === undefined,
                  onPress: () => {
                    if (onlyDestination) newThread(onlyDestination);
                  },
                },
              ]),
        ]}
        menus={
          destinations.length > 1
            ? [
                {
                  title: newThreadLabel,
                  icon: "square.and.pencil",
                  items: destinations.map((destination, index) => ({
                    id: `new-thread:${index}`,
                    title: destination.projectLabel,
                    ...(destination.environmentLabel === null
                      ? {}
                      : { subtitle: destination.environmentLabel }),
                    onPress: () => newThread(destination),
                  })),
                },
              ]
            : []
        }
      />
      <ScreenScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingTop: 8, paddingBottom: 32 }}
      >
        <GroupHubSummary members={members} />
        <SegmentedControl
          className="px-5 pb-2"
          role="tab"
          options={[
            { value: "threads", label: gt`Threads` },
            { value: "tasks", label: gt`Tasks` },
            { value: "artifacts", label: gt`Artifacts` },
          ]}
          selected={tab}
          onSelect={setTab}
        />
        {tab === "threads" ? (
          <GroupHubThreads members={members} />
        ) : tab === "tasks" ? (
          <GroupHubTasks members={memberIds} />
        ) : (
          <GroupHubArtifacts members={memberIds} />
        )}
      </ScreenScrollView>
    </View>
  );
}

/** What stands out in the group, on one wrapping line; nothing when nothing does. */
function GroupHubSummary(props: { readonly members: ReadonlyArray<EnvironmentThreadShell> }) {
  const gt = useGT();
  const m = useMessages();
  const { members } = props;
  const needsYou = members.filter(
    (thread) => thread.hasPendingApprovals || thread.hasPendingUserInput,
  ).length;
  const runCounts = taskRunCounts(
    useThreadGroupRunCounts(
      members.map((thread) => scopedThreadKey(thread.environmentId, thread.id)),
    ),
    m,
  );
  const pullRequests = threadGroupPullRequestCount(members);
  if (needsYou === 0 && runCounts.length === 0 && pullRequests === 0) return null;
  return (
    <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1 px-5 pb-3">
      {needsYou > 0 ? (
        <SummaryItem
          label={gt({ context: "count of threads that wait on the user" })`Needs you`}
          count={needsYou}
          className="text-warning-foreground"
        />
      ) : null}
      {runCounts.map((count) => (
        <SummaryItem
          key={count.label}
          label={count.label}
          count={count.count}
          className={count.text}
        />
      ))}
      {pullRequests > 0 ? (
        <View
          accessible
          accessibilityLabel={gt`Pull requests: ${{ count: String(pullRequests) }}`}
          className="flex-row items-center gap-1"
        >
          <SymbolView
            name={PullRequestGlyph.pullRequest}
            size={13}
            tintColorClassName="accent-foreground-tertiary"
          />
          <Text className="text-sm font-t3-medium tabular-nums text-foreground-tertiary">
            {pullRequests}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function SummaryItem(props: {
  readonly label: string;
  readonly count: number;
  readonly className: string;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${props.label}: ${props.count}`}
      className="flex-row items-center gap-1"
    >
      <Text className={cn("text-sm font-t3-medium tabular-nums", props.className)}>
        {props.count}
      </Text>
      <Text className="text-sm text-foreground-muted">{props.label}</Text>
    </View>
  );
}
