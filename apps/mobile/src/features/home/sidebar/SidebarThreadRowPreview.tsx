import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import type { SidebarRowLayout } from "@t3tools/client-runtime/thread-row-layout";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import { useMessages } from "gt-react-native";

import type { ThreadListProvider } from "../../../state/thread-list-environments";
import { presentThreadLinkedPullRequests } from "../../../state/thread-pr-presentation";
import type { ThreadRowProviderInstance } from "../../threads/thread-provider-instance";
import { SidebarThreadRowSurface } from "./SidebarThreadRow";

const EMPTY_PROJECT_MAP = new Map<string, EnvironmentProject>();
const EMPTY_RUN_COUNTS: ReadonlyArray<never> = [];

/**
 * Sample thread card for Settings › Thread rows, rendered with `SidebarThreadRowSurface` so the
 * preview always shows our real phone cards with no live RPC or swipe actions.
 */
export function SidebarThreadRowPreview(props: {
  readonly thread: EnvironmentThreadShell;
  readonly project: EnvironmentProject;
  readonly rowLayout: SidebarRowLayout;
  readonly timeLabel: string;
  readonly providers: ReadonlyArray<ThreadListProvider>;
  readonly providerInstance: ThreadRowProviderInstance | null;
  readonly environmentLabel: string | null;
  readonly environmentMachine: EnvironmentMachineKind;
  readonly selected: boolean;
  readonly onPress: () => void;
}) {
  const m = useMessages();
  const pr = presentThreadLinkedPullRequests(props.thread.pullRequests, m);
  return (
    <SidebarThreadRowSurface
      thread={props.thread}
      project={props.project}
      projectDisplayName={props.project.title}
      projectByKey={EMPTY_PROJECT_MAP}
      scratchWorkspaceRoot={undefined}
      rowLayout={props.rowLayout}
      timeLabel={props.timeLabel}
      runCounts={EMPTY_RUN_COUNTS}
      snoozed={false}
      projectFiltered={false}
      selected={props.selected}
      onGroupedCard
      providers={props.providers}
      providerInstance={props.providerInstance}
      environmentLabel={props.environmentLabel}
      environmentMachine={props.environmentMachine}
      pr={pr}
      onPress={props.onPress}
    />
  );
}
