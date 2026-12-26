import { use } from "react";

import { NativeWorkspaceModeContext } from "../../../native/v5-workspace-context";
import { useAdaptiveWorkspaceLayout } from "../../layout/adaptive-workspace-context";

/**
 * Whether the thread list beside the content uses upstream's `ThreadListRow`, with its group tint
 * and Add to group. The Chats list, also as iOS's native sidebar column, uses `SidebarThreadRow`.
 */
export function useUpstreamThreadRows(): boolean {
  const nativeSidebar = use(NativeWorkspaceModeContext);
  const { layout } = useAdaptiveWorkspaceLayout();
  return layout.usesSplitView && !nativeSidebar;
}
